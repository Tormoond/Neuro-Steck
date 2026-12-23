// Кадри польоту для прокрутки. Звичайне <video> перемотується надто повільно (кілька
// кадрів за весь політ), тому декодуємо самі: кожен кадр у файлі повний, і будь-який
// з'являється одразу — і вперед, і назад. Файл — «сирий» H.264 без контейнера.
const MAX_WAITING = 3; // скільки кадрів можуть чекати на відеокарту

// Кожен кадр починається зі службової мітки 00 00 00 01 09 (access unit delimiter)
const split = bytes => {
  const starts = [];
  for (let i = bytes.indexOf(9, 4); i > 0; i = bytes.indexOf(9, i + 1)) {
    if (bytes[i - 1] === 1 && !bytes[i - 2] && !bytes[i - 3] && !bytes[i - 4]) starts.push(i - 4);
  }
  return starts.map((start, i) => bytes.subarray(start, starts[i + 1] ?? bytes.length));
};

export const canDecodeFrames = async config =>
  'VideoDecoder' in window && (await VideoDecoder.isConfigSupported(config).catch(() => ({}))).supported === true;

// onFrame отримує VideoFrame; попередній кадр закриваємо самі
export const createFrameReader = (buffer, config, { onFrame, onError }) => {
  const chunks = split(new Uint8Array(buffer));
  let asked = -1; // який просили останнім
  let frame = null;
  let decoder = null;
  let isClosed = false;

  const open = () => {
    decoder = new VideoDecoder({
      output: next => {
        frame?.close();
        frame = next;
        onFrame(next);
      },
      // система забрала декодер (вкладка довго була у фоні) — відкриємо новий на наступному кадрі
      error: error => {
        decoder = null;
        asked = -1;
        if (!frame) onError(error); // ще нічого не показали — потрібен інший спосіб
      },
    });
    decoder.configure(config);
  };

  const show = index => {
    if (index === asked || isClosed || !chunks[index]) return;
    if (!decoder || decoder.state === 'closed') open();
    if (decoder.decodeQueueSize >= MAX_WAITING) return;
    asked = index;
    decoder.decode(new EncodedVideoChunk({ type: 'key', timestamp: index, data: chunks[index] }));
    decoder.flush().catch(() => {}); // не чекати на сусідні кадри
  };

  const close = () => {
    isClosed = true;
    if (decoder && decoder.state !== 'closed') decoder.close();
    frame?.close();
  };

  return { count: chunks.length, show, close };
};
