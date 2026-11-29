declare module 'utif' {
  export interface IFD {
    width: number;
    height: number;
    data: Uint8Array;
    [key: string]: unknown;
  }

  export function decode(buffer: ArrayBuffer | Uint8Array): IFD[];
  export function decodeImage(buffer: ArrayBuffer | Uint8Array, ifd: IFD): void;
  export function toRGBA8(ifd: IFD): Uint8Array;
  export function encodeImage(rgba: Uint8Array | ArrayBuffer, w: number, h: number): ArrayBuffer;
}
