/** A drawn grey square with a planted GPS note, never a person. The profile photo suites share it. */
export const PLACE = "GPS-26.2041,28.0473";

/** The smallest file the metadata stripper accepts as a JPEG, with an EXIF segment naming a place. */
export function jpeg(mark = 0): Buffer {
  const segment = (marker: number, body: Buffer) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
  };
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe1, Buffer.from(`Exif\0\0${PLACE}`, "latin1")),
    segment(0xdb, Buffer.alloc(65, 1)),
    segment(0xc0, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])),
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([mark, 0x12, 0x34, 0xff, 0xd9]),
  ]);
}
