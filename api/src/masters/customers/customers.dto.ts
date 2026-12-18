import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsOptional, ValidateNested } from 'class-validator';
import { GSTIN_PATTERN, OptionalPattern, OptionalText, PHONE_PATTERN, PINCODE_PATTERN, RequiredText } from '../../common/dto.js';
import { PageQuery } from '../../common/pagination.js';

export class ContactDto {
  @RequiredText(100)
  name!: string;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  mobile?: string | null;

  @OptionalText(100)
  designation?: string | null;
}

export class CustomerDto {
  @RequiredText(150)
  name!: string;

  @OptionalText(500)
  address?: string | null;

  @OptionalText(100)
  city?: string | null;

  @OptionalPattern(PINCODE_PATTERN, 'must be 6 digits', 6)
  pincode?: string | null;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  phone?: string | null;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  mobile?: string | null;

  @OptionalPattern(PHONE_PATTERN, 'must be 6-20 digits, + ( ) - or spaces', 20)
  fax?: string | null;

  @OptionalText(150)
  @IsOptional()
  @IsEmail()
  email?: string | null;

  @OptionalPattern(GSTIN_PATTERN, 'must be a valid 15-character GSTIN', 15)
  gstin?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ContactDto)
  contacts: ContactDto[] = [];
}

export class CustomerListQuery extends PageQuery {
  /** `true` or `false`; omit for all. */
  @IsOptional()
  @Type(() => String)
  active?: 'true' | 'false';
}

export class ContactResponse {
  id!: number;
  name!: string;
  mobile!: string | null;
  designation!: string | null;
}

export class CustomerResponse {
  id!: number;
  name!: string;
  address!: string | null;
  city!: string | null;
  pincode!: string | null;
  phone!: string | null;
  mobile!: string | null;
  fax!: string | null;
  email!: string | null;
  gstin!: string | null;
  active!: boolean;
  contacts!: ContactResponse[];
}
