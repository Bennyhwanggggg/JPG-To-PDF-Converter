declare module 'utif' {
  export interface IFD {
    width: number;
    height: number;
    data: Uint8Array;
    [key: string]: unknown;
  }

  export function decode(buffer: ArrayBufferLike): IFD[];
  export function decodeImage(buffer: ArrayBufferLike, ifd: IFD): void;
  export function toRGBA8(ifd: IFD): Uint8Array;
}
