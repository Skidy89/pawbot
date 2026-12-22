export class logger {
  static log(message: string): void {
    console.log(message);
  }
  static reportError(message: string): void {
    throw new Error(message);
  }
}
