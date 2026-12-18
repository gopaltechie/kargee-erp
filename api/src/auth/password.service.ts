import { Injectable, type OnModuleInit } from '@nestjs/common';
import argon2 from 'argon2';

export const MIN_PASSWORD_LENGTH = 12;

/** argon2id hashing. `verify` always does the hashing work, so an unknown user costs as much as a wrong password. */
@Injectable()
export class PasswordService implements OnModuleInit {
  private dummyHash = '';

  async onModuleInit(): Promise<void> {
    this.dummyHash = await argon2.hash('not-a-real-password-for-timing');
  }

  hash(password: string): Promise<string> {
    return argon2.hash(password);
  }

  /** Pass `undefined` when the user does not exist; the result is then always false. */
  async verify(password: string, hash: string | undefined): Promise<boolean> {
    const matches = await argon2.verify(hash ?? this.dummyHash, password).catch(() => false);
    return hash !== undefined && matches;
  }
}
