import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** Forms send empty boxes as `""`. Treat them as "not provided" and trim the rest. */
const blankToNull = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? (value.trim() === '' ? null : value.trim()) : value;

/** Optional text, trimmed, empty becomes null. */
export function OptionalText(max = 200) {
  return applyDecorators(Transform(blankToNull), IsOptional(), IsString(), MaxLength(max));
}

/** Optional text that must match a pattern when present (GSTIN, PAN, IFSC, pincode ...). */
export function OptionalPattern(pattern: RegExp, message: string, max = 50) {
  return applyDecorators(Transform(blankToNull), IsOptional(), IsString(), MaxLength(max), Matches(pattern, { message }));
}

/** Required text, trimmed. */
export function RequiredText(max = 200) {
  return applyDecorators(Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)), IsString(), IsNotEmpty(), MaxLength(max));
}

export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const PINCODE_PATTERN = /^[0-9]{6}$/;
export const PHONE_PATTERN = /^[0-9+()\- ]{6,20}$/;
