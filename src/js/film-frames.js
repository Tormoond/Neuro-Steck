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

// Чи декодує відео відеокарта. Якщо ні — 1080p для процесора заважкий, беремо 720p
export const hasFastDecoder = config => canDecodeFrames({ ...config, hardwareAcceleration: 'prefer-hardware' });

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

const AHEAD = 10; // скільки кадрів циклу в роботі: деякі декодери тримають у себе до чотирьох
const READY = 4; // скільки готових кадрів чекають на показ — більше лише займає пам'ять
const SILENT_MS = 700; // декодер мовчить довше — починаємо цикл заново

// Безшовний цикл: кадри йдуть у декодер по колу, тож на повторі немає ні паузи, ні перемотки
// (звичайне <video loop> у цій сцені завмирало на секунду-дві). Повний кадр — лише перший.
// На екрані — перелив попереднього кадру в поточний, тому рух плавний на будь-якій частоті.
export const createLoopPlayer = (buffer, config, { fps, onFrame, onError }) => {
  const chunks = split(new Uint8Array(buffer));
  const ready = []; // розкодовані кадри, що чекають своєї черги
  let decoder = null;
  let next = 0; // який кадр віддаємо декодеру
  let sent = 0;
  let waiting = 0; // скільки кадрів ще в декодері
  let frame = null; // поточний кадр
  let previous = null; // кадр, з якого переливаємо
  let last = 0;
  let phase = 1; // 0 — видно попередній кадр, 1 — поточний
  let heardAt = 0; // коли декодер востаннє віддав кадр
  let isClosed = false;

  const drop = () => {
    ready.forEach(item => item.close());
    ready.length = 0;
    waiting = 0;
    next = 0;
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = null;
  };

  const open = () => {
    const current = new VideoDecoder({
      output: item => {
        if (current !== decoder) {
          item.close(); // кадр зі старого проходу
          return;
        }
        waiting -= 1;
        heardAt = performance.now();
        ready.push(item);
        if (!frame) show();
      },
      error: error => {
        if (current !== decoder) return;
        drop(); // декодер забрала система — наступний кадр почне цикл спочатку
        if (!frame) onError(error);
      },
    });
    decoder = current;
    decoder.configure(config);
    heardAt = performance.now();
  };

  const feed = () => {
    if (isClosed) return;
    if (!decoder) open();
    // по два за раз: запас набирається поступово; на старті більше, щоб швидше побачити перший кадр
    for (let i = 0; i < (frame ? 2 : 6) && waiting + ready.length < AHEAD && ready.length < READY; i += 1) {
      decoder.decode(
        new EncodedVideoChunk({ type: next ? 'delta' : 'key', timestamp: sent, data: chunks[next] })
      );
      waiting += 1;
      sent += 1; // час лише зростає, навіть коли цикл почався знову
      next = (next + 1) % chunks.length;
    }
  };

  const show = () => {
    const item = ready.shift();
    if (!item) return false;
    previous?.close();
    previous = frame;
    frame = item;
    onFrame(item);
    return true;
  };

  // Викликаємо щокадру, поки цикл на екрані; повертає, наскільки вже видно поточний кадр
  const play = now => {
    if (now - last > 200) heardAt = now; // щойно повернулись до циклу
    if (decoder && !ready.length && now - heardAt > SILENT_MS) drop();
    const passed = Math.min(0.1, (now - last) / 1000); // після паузи не наздоганяємо
    last = now;
    phase += passed * fps;
    while (phase >= 1 && show()) phase -= 1;
    phase = Math.min(1, phase); // наступний ще не готовий — чекаємо на поточному, без стрибка
    feed();
    return phase;
  };

  // Наступний показ почнеться з першого кадру
  const rewind = () => {
    drop();
    feed();
  };

  const close = () => {
    isClosed = true;
    drop();
    previous?.close();
    frame?.close();
  };

  return { count: chunks.length, feed, play, rewind, close };
};
