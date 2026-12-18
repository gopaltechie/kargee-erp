import { createMongoAbility, type MongoAbility, type RawRuleOf } from '@casl/ability'

export type AppAbility = MongoAbility<[string, string]>
export type AppRule = RawRuleOf<AppAbility>

/** The same ability the server enforces, built from the rules `GET /auth/me` returns. Hiding is convenience only. */
export function buildAbility(rules: AppRule[]): AppAbility {
  return createMongoAbility<AppAbility>(rules)
}

/** What a signed-out visitor can do: nothing. */
export const emptyAbility = (): AppAbility => buildAbility([])
