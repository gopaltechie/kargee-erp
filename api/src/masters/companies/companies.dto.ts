import { IsEmail, IsOptional } from 'class-validator';
import { GSTIN_PATTERN, IFSC_PATTERN, OptionalPattern, OptionalText, PAN_PATTERN, PHONE_PATTERN, RequiredText } from '../../common/dto.js';

/** An internal company (a legal entity that issues documents). Its details print on the invoice. */
export class CompanyDto {
  @RequiredText(150)
  name!: string;

  @OptionalText(500)
  address?: string | null;

  @OptionalText(100)
  state?: string | null;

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

  @OptionalPattern(PAN_PATTERN, 'must look like AAAAA9999A', 10)
  pan?: string | null;

  @OptionalText(50)
  cstNo?: string | null;

  @OptionalText(50)
  tinNo?: string | null;

  @OptionalText(150)
  accountName?: string | null;

  @OptionalText(150)
  bankName?: string | null;

  @OptionalText(50)
  accountNo?: string | null;

  @OptionalPattern(IFSC_PATTERN, 'must look like AAAA0XXXXXX', 11)
  ifscCode?: string | null;
}

export class CompanyResponse extends CompanyDto {
  id!: number;
}
