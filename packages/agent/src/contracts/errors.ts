export class InvalidBufferCapacityError extends Error {
  constructor(public readonly capacity: number) {
    super(`Invalid buffer capacity: ${capacity}. Capacity must be a positive number.`);
    this.name = 'InvalidBufferCapacityError';

    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class UnsupportedDropPolicyError extends Error {
  constructor(public readonly policy: string) {
    super(`Unsupported drop policy: "${policy}".`);
    this.name = 'UnsupportedDropPolicyError';

    Object.setPrototypeOf(this, new.target.prototype);
  }
}
