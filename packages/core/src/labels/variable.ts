import type { Point, Polyline } from "../geometry/index.js";
import { progressIn } from "../geometry/lerp.js";
import type { Matrix } from "../geometry/transform.js";
import {
	fromTranslationRotationScale,
	scaleFactorOf,
} from "../geometry/transform.js";
import { Invalidate, themeContext } from "../scene/context.js";
import { memo } from "../scene/node.js";
import { definePrimitive } from "../scene/primitive.js";
import { lastMatrix } from "../scene/shape.js";
import type { TextNode, TextNodeProps } from "../scene/text.js";
import { text } from "../scene/text.js";
import type { Definition, PropsDescriptor, SceneNode } from "../scene/types.js";
import { bakeTextFont } from "../spec/bake.js";
import type { BoxStyle } from "../spec/metrics.js";
import { fontLoads, labelBox } from "../spec/metrics.js";
import type { ColorSpec } from "../themes/roles.js";
import type { Theme } from "../themes/types.js";
import type { DecimalNumberProps } from "./decimal-number.js";
import {
	alongRun,
	type DecimalNumberNode,
	decimalNumber,
	decimalNumberProps,
	lastFormatted,
} from "./decimal-number.js";
import type { FormattedNumber } from "./digits.js";
import { layoutGlyphs } from "./digits.js";
import { boxPolyline, leftEdgeOf, TextLayoutNode } from "./text-layout.js";

/** @category Text & numbers */
export interface VariableProps extends DecimalNumberProps {
	/**
	 * Where the anchor sits along the whole line. Left by default (Manim's
	 * `edge_to_fix=LEFT`), unlike `label` / `decimalNumber`, which centre: the
	 * name is the fixed edge and the number grows to its right.
	 * @default `"left"`
	 */
	align?: CanvasTextAlign;
	/** The name on the left. Plain text; a LaTeX name is `@sophistry/core/latex`'s. */
	label: string;
	/** Defaults to `=`. Any relation: `≈`, `≤`, `→`. */
	relation?: string;
	/**
	 * Gap either side of the relation.
	 * @default 0.18
	 */
	gap?: number;
	/** Colour of the name and relation. Defaults to the number's colour. */
	labelColor?: ColorSpec;
	/** Variable names are italic in maths setting, so this defaults to true. */
	labelItalic?: boolean;
}

const DEFAULT_RELATION_GAP = 0.18;

/** The three parts' offsets and widths along the line, in local units. */
interface VariableParts {
	total: number;
	label: { at: number; width: number };
	relation: { at: number; width: number };
	number: { at: number; width: number };
}

/**
 * A `variable` node: its handle is the whole line's box, and `text()` the
 * whole line as drawn.
 *
 * @category Text & numbers
 */
export class VariableNode extends TextLayoutNode<VariableProps> {
	private parts: VariableParts | null = null;
	private formatted: FormattedNumber | null = null;
	private textStyle: BoxStyle | null = null;
	private nameNode: TextNode<TextNodeProps> | null = null;
	private relationNode: TextNode<TextNodeProps> | null = null;
	private numberNode: DecimalNumberNode | null = null;
	private shown: readonly SceneNode[] = [];

	private readonly formatOf = lastFormatted();
	private readonly textStyleOf = memo(
		(
			fontSize: number,
			fontFamily: string | undefined,
			fontWeight: string | number | undefined,
			labelItalic: boolean | undefined,
			baseline: CanvasTextBaseline | undefined,
			theme: Theme,
			perUnit: number,
		) => ({
			...bakeTextFont(
				{ fontSize, fontFamily, fontWeight, italic: labelItalic ?? true },
				theme,
				perUnit,
			),
			align: "left" as CanvasTextAlign,
			baseline: baseline ?? ("middle" as CanvasTextBaseline),
		}),
	);
	private readonly partsOf = memo(
		(
			name: string,
			relation: string,
			formatted: FormattedNumber,
			style: BoxStyle,
			perUnit: number,
			tabular: boolean | undefined,
			minIntegerDigits: number | undefined,
			reserveSign: boolean | undefined,
			decimalSeparator: string | undefined,
			minusSign: string | undefined,
			gap: number,
			align: CanvasTextAlign,
			_fontEpoch: number,
		): VariableParts => {
			const labelWidth = labelBox(name, style).maxX / perUnit;
			const relationWidth =
				labelBox(relation, { ...style, italic: false }).maxX / perUnit;
			const numberWidth =
				layoutGlyphs(formatted.text, style, {
					tabular,
					padDigits: Math.max(
						0,
						(minIntegerDigits ?? 0) - formatted.integerDigits,
					),
					padSign: (reserveSign ?? false) && !formatted.hasSign,
					numericEnd: formatted.numericEnd,
					decimalSeparator,
					minusSign,
				}).width / perUnit;

			const total = labelWidth + gap + relationWidth + gap + numberWidth;
			const left = leftEdgeOf(total, align);

			return {
				total,
				label: { at: left, width: labelWidth },
				relation: { at: left + labelWidth + gap, width: relationWidth },
				number: {
					at: left + labelWidth + gap + relationWidth + gap,
					width: numberWidth,
				},
			};
		},
	);
	private readonly outlineOf = memo(
		(
			text: string,
			style: BoxStyle,
			yUp: boolean,
			perUnit: number,
			total: number,
			align: CanvasTextAlign,
			_fontEpoch: number,
		): Polyline[] => {
			const box = labelBox(text, style, yUp);
			const minX = leftEdgeOf(total, align);
			return [
				boxPolyline(minX, box.minY / perUnit, minX + total, box.maxY / perUnit),
			];
		},
	);
	private readonly matrixOf = lastMatrix();

	protected layout(): readonly SceneNode[] {
		const props = this.props;
		const theme = this.context(themeContext);
		const perUnit = scaleFactorOf(this.space.matrix) || 1;
		const fontSize = props.fontSize ?? theme.defaults.fontSize;
		const color = props.color ?? theme.palette.foreground;
		const relation = props.relation ?? "=";
		const align = props.align ?? "left";

		const textStyle = this.textStyleOf(
			fontSize,
			props.fontFamily,
			props.fontWeight,
			props.labelItalic,
			props.baseline,
			theme,
			perUnit,
		);
		const formatted = this.formatOf(props, props.value);
		const parts = this.partsOf(
			props.label ?? "",
			relation,
			formatted,
			textStyle,
			perUnit,
			props.tabular,
			props.minIntegerDigits,
			props.reserveSign,
			props.decimalSeparator,
			props.minusSign,
			props.gap ?? DEFAULT_RELATION_GAP,
			align,
			fontLoads.peek(),
		);
		this.textStyle = textStyle;
		this.formatted = formatted;
		this.parts = parts;

		if (props.visible === false) {
			this.nameNode = null;
			this.relationNode = null;
			this.numberNode = null;
			this.shown = [];
			return this.shown;
		}

		/** Each part's share of one left-to-right reveal across the whole line. */
		const share = (from: number, width: number): number => {
			const revealed = parts.total * Math.min(1, props.progress ?? 1);
			const start = from - parts.label.at;
			if (width <= 0) return 1;
			return progressIn(revealed, start, start + width);
		};
		const anchorFor = (along: number): Point =>
			alongRun(props.x ?? 0, props.y ?? 0, along, 0, props.rotation ?? 0);

		const labelAt = anchorFor(parts.label.at);
		const relationAt = anchorFor(parts.relation.at);
		const numberAt = anchorFor(parts.number.at);
		const nameColor = props.labelColor ?? color;

		this.nameNode ??= text.create({ text: "" });
		const nameNode = this.nameNode;
		nameNode.update({
			text: props.label ?? "",
			x: labelAt.x,
			y: labelAt.y,
			align: "left",
			baseline: props.baseline,
			fontSize,
			fontFamily: props.fontFamily,
			fontWeight: props.fontWeight,
			italic: props.labelItalic ?? true,
			color: nameColor,
			rotation: props.rotation,
			opacity: props.opacity,
			zIndex: props.zIndex,
			progress: share(parts.label.at, parts.label.width),
		});
		this.relationNode ??= text.create({ text: "" });
		const relationNode = this.relationNode;
		relationNode.update({
			text: relation,
			x: relationAt.x,
			y: relationAt.y,
			align: "left",
			baseline: props.baseline,
			fontSize,
			fontFamily: props.fontFamily,
			fontWeight: props.fontWeight,
			color: nameColor,
			rotation: props.rotation,
			opacity: props.opacity,
			zIndex: props.zIndex,
			progress: share(parts.relation.at, parts.relation.width),
		});
		this.numberNode ??= decimalNumber.create({ value: 0 });
		const numberNode = this.numberNode;
		numberNode.update({
			value: props.value,
			decimalPlaces: props.decimalPlaces,
			sign: props.sign,
			unit: props.unit,
			ellipsis: props.ellipsis,
			groupDigits: props.groupDigits,
			groupSeparator: props.groupSeparator,
			decimalSeparator: props.decimalSeparator,
			minusSign: props.minusSign,
			fontSize: props.fontSize,
			fontFamily: props.fontFamily,
			fontWeight: props.fontWeight,
			baseline: props.baseline,
			rotation: props.rotation,
			letterSpacing: props.letterSpacing,
			opacity: props.opacity,
			tabular: props.tabular,
			minIntegerDigits: props.minIntegerDigits,
			reserveSign: props.reserveSign,
			zIndex: props.zIndex,
			visible: props.visible,
			digitStyle: props.digitStyle,
			x: numberAt.x,
			y: numberAt.y,
			align: "left",
			color,
			italic: props.italic,
			progress: share(parts.number.at, parts.number.width),
		});

		if (this.shown.length === 0)
			this.shown = [nameNode, relationNode, numberNode];
		return this.shown;
	}

	/** The whole line's box in local units, oriented for `yUp`. */
	protected localOutline(): readonly Polyline[] | null {
		const formatted = this.formatted;
		const style = this.textStyle;
		const parts = this.parts;
		if (!formatted || !style || !parts) return null;
		return this.outlineOf(
			formatted.text,
			style,
			this.space.yUp,
			scaleFactorOf(this.space.matrix) || 1,
			parts.total,
			this.props.align ?? "left",
			fontLoads.peek(),
		);
	}

	protected localMatrix(): Matrix | null {
		const props = this.props;
		return this.matrixOf(
			fromTranslationRotationScale({
				x: props.x,
				y: props.y,
				rotation: props.rotation,
			}),
		);
	}

	/** The whole line as drawn, `"x = 3.00"`. */
	text(): string {
		this.refresh();
		return `${this.props.label ?? ""} ${this.props.relation ?? "="} ${this.formatted?.text ?? ""}`;
	}

	protected override disposeContents(): void {
		super.disposeContents();
		this.nameNode = null;
		this.relationNode = null;
		this.numberNode = null;
		this.shown = [];
	}
}

/**
 * Descriptor entries for every {@link VariableProps} key.
 *
 * @category Text & numbers
 */
export const variableProps: PropsDescriptor<VariableProps> = Object.freeze({
	...decimalNumberProps,
	align: { default: "left", invalidates: Invalidate.UPDATE },
	label: { default: "", invalidates: Invalidate.UPDATE },
	relation: { default: "=", invalidates: Invalidate.UPDATE },
	gap: { default: DEFAULT_RELATION_GAP, invalidates: Invalidate.UPDATE },
	labelColor: { invalidates: Invalidate.UPDATE },
	labelItalic: { default: true, invalidates: Invalidate.UPDATE },
});

/**
 * `label = value`: Manim's `Variable`. Composed of two `text` nodes and a
 * `decimalNumber`, placed off their own measured widths; the reveal is spent
 * across the three parts by width. Defaults to `align: "left"`.
 *
 * Accepts every {@link DecimalNumberProps} field; `x`/`y` anchor the whole
 * line, and the node's handle is the whole line's box.
 *
 * @example
 * ```ts
 * import { createScene, track, variable } from "@sophistry/core";
 *
 * const scene = createScene({ host: document.body });
 * scene.add(variable.create({ label: "t", value: track(0), decimalPlaces: 1, x: -3 }));
 * ```
 *
 * @category Text and formulas
 */
export const variable: Definition<VariableProps, VariableNode> =
	definePrimitive<VariableProps, VariableNode>({
		name: "Variable",
		props: variableProps,
		node: (definition) => new VariableNode(definition),
	});
