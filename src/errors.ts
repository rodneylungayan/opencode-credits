/**
 * Throw this from an adapter when it could read data but cannot be sure the data belongs to this account.
 * The row is shown with a warning and no numbers, instead of risking another account's values.
 */
export class Unverified extends Error {
  constructor(message: string) {
    super(message)
    this.name = "Unverified"
  }
}
