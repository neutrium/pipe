import type { ExclusiveOptions } from '../internal/option-types.js';
import type { Quantity } from '@neutrium/quantity';
import type { ComponentMetadata } from '../components/Component.js';

export interface LossSource {
	readonly title: string;
	readonly url: string;
	readonly section: string;
	/** One-based data row, excluding the table header. */
	readonly tableRow?: number;
	readonly accessed: string;
	readonly revision: string;
}
export type FittingLossModel =
	| { readonly kind: 'fixedK'; readonly k: number }
	| { readonly kind: 'twoK'; readonly k1: number; readonly kInfinity: number }
	| { readonly kind: 'threeK'; readonly k1: number; readonly kInfinity: number; readonly kD: number; readonly diameterUnit: 'in' | 'mm' }
	| { readonly kind: 'equivalentLength'; readonly lengthToDiameter: number };
export type AreaChangeKind = 'squareReduction' | 'taperedReduction' | 'roundedReduction' |
	'thinOrifice' | 'thickOrifice' | 'squareExpansion' | 'taperedExpansion' | 'roundedExpansion';
export type FittingCategory = 'elbow' | 'tee' | 'valve' | 'joiner' | 'meter' | 'areaChange';
export type HydraulicLossModel = FittingLossModel | { readonly kind: AreaChangeKind };

export interface NumericRange
{
	readonly min?: number;
	readonly max?: number
}

/** Source-stated constraints, not operating state. Omission means unknown. */
export interface LossApplicability
{
	readonly openingFraction?: number;
	/** Source theta in degrees; no conversion to opening fraction is implied. */
	readonly openingAngle?: number;
	readonly reynoldsNumber?: NumericRange;
	/** Nominal diameter range in metres, only when provided by the source. */
	readonly nominalDiameterMetres?: NumericRange;
	readonly regime?: 'incompressible' | 'compressible';
}

/** Structured physical compatibility. Catalogue keys are opaque identifiers. */
export interface CatalogueGeometry
{
	readonly connections?: readonly string[];
	readonly angle?: number;
	readonly bendRadiusRatio?: number;
	readonly valveTypes?: readonly string[];
	readonly boreRatio?: number;
	readonly style?: string;
	readonly flowPath?: readonly [string, string];
}

export interface LossSpecification<M = FittingLossModel>
{
	readonly name: string;
	readonly loss: M;
	readonly catalogueKey?: string;
	readonly category?: FittingCategory;
	readonly source?: LossSource;
	readonly notes?: readonly string[];
	readonly geometry?: CatalogueGeometry;
	readonly applicability?: LossApplicability;
}

export interface CatalogueEntry<M = FittingLossModel> extends LossSpecification<M>
{
	readonly catalogueKey: string;
	readonly category: FittingCategory;
	readonly source: LossSource;
}

/** A named internal flow section can differ from both connection bores. */
export interface FlowSection
{
	readonly name: string;
	readonly area: Quantity;
	readonly hydraulicDiameter: Quantity;
}

export interface FlowSectionInput extends Omit<FlowSection, 'area' | 'hydraulicDiameter'>
{
	readonly area: string | Quantity;
	readonly hydraulicDiameter: string | Quantity;
}

export type HydraulicReference = { readonly kind: 'port'; readonly port: string } | { readonly kind: 'section'; readonly section: FlowSection };

export type HydraulicReferenceInput = { readonly kind: 'port'; readonly port: string } | { readonly kind: 'section'; readonly section: FlowSectionInput };

/** One selected correlation. Alternative methods must never be summed. */
export interface HydraulicCharacteristics extends LossSpecification<HydraulicLossModel>
{
	/** Connection used for nominal-size inference and the default velocity reference. */
	readonly referencePort: string;
	readonly flowPath: readonly [string, string];
	/** Defaults to both for fitting models and forward for area changes. */
	readonly direction?: 'both' | 'forward';
	readonly reference?: HydraulicReference;
	readonly nominalDiameter?: Quantity;
}

/** Selected characteristics with the effective direction made explicit by the resolver. */
export interface ResolvedHydraulicCharacteristics extends HydraulicCharacteristics
{
	readonly direction: 'both' | 'forward';
}

export interface HydraulicCharacteristicsInput extends Omit<HydraulicCharacteristics, 'nominalDiameter' | 'reference'>
{
	readonly nominalDiameter?: string | Quantity;
	readonly reference?: HydraulicReferenceInput;
}

export interface NamedHydraulicModel extends HydraulicCharacteristics
{
	readonly id: string
}

export interface NamedHydraulicModelInput extends HydraulicCharacteristicsInput
{
	readonly id: string
}

/** Versioned multi-port data. Port names define physical roles, not a fixed operating direction. */
export interface JunctionModel
{
	readonly kind: 'junction';
	readonly model: string;
	readonly version: number;
	readonly ports: readonly string[];
	readonly parameters: ComponentMetadata;
}

/** Older definitions without version normalize to version 1. */
export type JunctionModelInput = Omit<JunctionModel, 'version'> & { readonly version?: number };
/** Nonnegative effective piezometric-head resistance, referenced to this port's actual bore. */
export type JunctionPortResistance = { readonly inflowK: number; readonly outflowK: number };

export interface PortResistanceJunction extends JunctionModel
{
	readonly model: 'portResistance';
	readonly version: 1;
	readonly parameters: {
		readonly headBasis: 'piezometric';
		readonly coefficients: Readonly<Record<string, JunctionPortResistance>>;
	};
}

/** Independent selectable paths/methods, or an explicitly coupled model owned by a solver. */
export type HydraulicModelSet =
	| { readonly kind: 'paths'; readonly models: readonly NamedHydraulicModel[]; readonly defaultModel?: string }
	| JunctionModel;

export type HydraulicModelSetInput =
	| { readonly kind: 'paths'; readonly models: readonly NamedHydraulicModelInput[]; readonly defaultModel?: string }
	| JunctionModelInput;

export interface HydraulicSelection
{
	readonly model?: string;
	/** Requested physical flow direction, expressed using component port names. */
	readonly flowPath?: readonly [string, string];
}

/** Constructors resolve catalogue data in one call. The three data sources are mutually exclusive. */
export type CatalogueLossOptions = {
	readonly nominalDiameter?: string | Quantity;
} & ExclusiveOptions<{
	catalogueKey: string;
	hydraulics: HydraulicCharacteristicsInput;
	hydraulicModels: HydraulicModelSetInput;
}>;

