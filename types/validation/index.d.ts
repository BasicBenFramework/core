/**
 * Validate data against rules
 *
 * The result's `values` holds the fields that passed, and only fields the
 * schema declares: an allowlist of the input, so extra keys in a request body
 * never reach the caller's insert or update. A declared field the input left
 * out (`undefined`) is left out of `values` too; `null` and `''` are kept, so a
 * form can still clear a field.
 *
 * @param {Object} data - Data to validate
 * @param {Object} schema - Validation schema { field: [rules] }
 * @returns {Promise<ValidationResult>}
 *
 * @example
 * const result = await validate(req.body, {
 *   email: [rules.required, rules.email],
 *   password: [rules.required, rules.min(8)]
 * })
 *
 * if (result.fails()) {
 *   return res.status(422).json({ errors: result.errors })
 * }
 * await User.create(result.values) // only email and password
 */
export function validate(data: any, schema: any): Promise<ValidationResult>;
/**
 * Create custom rule with custom message
 */
export function rule(validator: any, message: any): (value: any, field: any, data: any) => Promise<any>;
export namespace rules {
    export function required(value: any, field: any): string;
    export let optional: string;
    export function string(value: any, field: any): string;
    export function numeric(value: any, field: any): string;
    export function integer(value: any, field: any): string;
    export function boolean(value: any, field: any): string;
    export function array(value: any, field: any): string;
    export function email(value: any, field: any): string;
    export function url(value: any, field: any): string;
    export function min(minValue: any): (value: any, field: any) => string;
    export function max(maxValue: any): (value: any, field: any) => string;
    export function between(min: any, max: any): (value: any, field: any) => string;
    export function _in(...allowed: any[]): (value: any, field: any) => string;
    export { _in as in };
    export function notIn(...disallowed: any[]): (value: any, field: any) => string;
    export function regex(pattern: any): (value: any, field: any) => string;
    export function confirmed(confirmField: any): (value: any, field: any, data: any) => string;
    export function different(otherField: any): (value: any, field: any, data: any) => string;
    export function length(len: any): (value: any, field: any) => string;
    export function alphanumeric(value: any, field: any): string;
    export function alpha(value: any, field: any): string;
    export function date(value: any, field: any): string;
    export function before(dateStr: any): (value: any, field: any) => string;
    export function after(dateStr: any): (value: any, field: any) => string;
    export function unique(table: string, column?: string, exceptId?: number | string): (value: any, field: any) => Promise<string>;
    export function exists(table: string, column?: string): (value: any, field: any) => Promise<string>;
}
/**
 * Validation result class
 */
declare class ValidationResult {
    /**
     * @param {Record<string, string[]>} errors
     * @param {Record<string, any>} [values]
     */
    constructor(errors: Record<string, string[]>, values?: Record<string, any>);
    /** Messages per failing field. */
    errors: Record<string, string[]>;
    /** The declared fields that passed, as given; undeclared keys are dropped. */
    values: Record<string, any>;
    /**
     * Check if validation failed
     */
    fails(): boolean;
    /**
     * Check if validation passed
     */
    passes(): boolean;
    /**
     * Get first error for a field
     */
    first(field: any): string;
    /**
     * Get all errors as flat array
     */
    all(): {
        field: string;
        message: string;
    }[];
}
export {};
