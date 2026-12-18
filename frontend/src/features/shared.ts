/** Server values may be `null`; inputs always hold text. */
export const str = (value: string | number | null | undefined): string => (value === null || value === undefined ? '' : String(value))

/** An id typed into a `<select>` is text; `''` means none. */
export const idOrNull = (value: string): number | null => (value === '' ? null : Number(value))

export const idText = (value: number | null | undefined): string => (value === null || value === undefined ? '' : String(value))

/** Blank text becomes `null` so the API treats it as not given. */
export const orNull = (value: string): string | null => (value.trim() === '' ? null : value.trim())

/** A whole number typed into a text box; blank or not a number becomes `null` and the server reports it. */
export const intOrNull = (value: string): number | null => (value.trim() === '' || Number.isNaN(Number(value)) ? null : Number(value))
