import * as ort from "onnxruntime-web";

export interface FaceBox {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  score: number;
}

export interface DetectedFace {
  box: FaceBox;
  embedding: number[]; // 512-dim L2-normalized vector
}

let detectorSession: ort.InferenceSession | null = null;
let recognizerSession: ort.InferenceSession | null = null;
let initPromise: Promise<void> | null = null;

function configureOrt() {
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = 1;
}

export async function initFaceEngine(): Promise<{ backend: string }> {
  if (detectorSession && recognizerSession) {
    return { backend: "wasm" };
  }

  if (!initPromise) {
    initPromise = (async () => {
      configureOrt();
      const executionProviders: ort.InferenceSession.ExecutionProviderConfig[] = [
        "wasm",
      ];

      const [det, rec] = await Promise.all([
        ort.InferenceSession.create("/models/ultraface-320.onnx", {
          executionProviders,
        }),
        ort.InferenceSession.create("/models/arcface-mbf.onnx", {
          executionProviders,
        }),
      ]);

      detectorSession = det;
      recognizerSession = rec;
    })();
  }

  await initPromise;
  return { backend: "wasm" };
}

function iou(a: FaceBox, b: FaceBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const areaA = a.width * a.height;
  const areaB = b.width * b.height;
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

function nms(boxes: FaceBox[], iouThreshold = 0.35): FaceBox[] {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const selected: FaceBox[] = [];
  for (const box of sorted) {
    if (selected.every((s) => iou(s, box) < iouThreshold)) {
      selected.push(box);
    }
  }
  return selected;
}

function imageToDetectorTensor(img: HTMLImageElement): ort.Tensor {
  const width = 320;
  const height = 240;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);

  const floatData = new Float32Array(1 * 3 * height * width);
  const planeSize = width * height;
  for (let i = 0; i < planeSize; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    floatData[i] = (r - 127.0) / 128.0;
    floatData[planeSize + i] = (g - 127.0) / 128.0;
    floatData[2 * planeSize + i] = (b - 127.0) / 128.0;
  }

  return new ort.Tensor("float32", floatData, [1, 3, height, width]);
}

function cropFaceToRecognizerTensor(
  img: HTMLImageElement,
  box: FaceBox
): ort.Tensor {
  const size = 112;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  // Add 15% padding around face for better ArcFace alignment
  const padX = box.width * 0.15;
  const padY = box.height * 0.15;
  const sx = Math.max(0, (box.x - padX) * natW);
  const sy = Math.max(0, (box.y - padY) * natH);
  const sw = Math.min(natW - sx, (box.width + 2 * padX) * natW);
  const sh = Math.min(natH - sy, (box.height + 2 * padY) * natH);

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const floatData = new Float32Array(1 * 3 * size * size);
  const planeSize = size * size;
  for (let i = 0; i < planeSize; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    floatData[i] = (r - 127.5) / 127.5;
    floatData[planeSize + i] = (g - 127.5) / 127.5;
    floatData[2 * planeSize + i] = (b - 127.5) / 127.5;
  }

  return new ort.Tensor("float32", floatData, [1, 3, size, size]);
}

function l2Normalize(vec: Float32Array): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq) || 1;
  return Array.from(vec, (v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

export async function detectAndEmbedFaces(
  img: HTMLImageElement,
  scoreThreshold = 0.65
): Promise<{ faces: DetectedFace[]; inferenceMs: number }> {
  const t0 = performance.now();
  await initFaceEngine();

  if (!detectorSession || !recognizerSession) {
    throw new Error("Face engine failed to initialize.");
  }

  const inputName = detectorSession.inputNames[0];
  const inputTensor = imageToDetectorTensor(img);
  const results = await detectorSession.run({ [inputName]: inputTensor });

  const scoresData = results[detectorSession.outputNames[0]].data as Float32Array;
  const boxesData = results[detectorSession.outputNames[1]].data as Float32Array;
  const numAnchors = scoresData.length / 2;

  const rawBoxes: FaceBox[] = [];
  for (let i = 0; i < numAnchors; i++) {
    const faceScore = scoresData[i * 2 + 1];
    if (faceScore >= scoreThreshold) {
      const x1 = Math.max(0, boxesData[i * 4]);
      const y1 = Math.max(0, boxesData[i * 4 + 1]);
      const x2 = Math.min(1, boxesData[i * 4 + 2]);
      const y2 = Math.min(1, boxesData[i * 4 + 3]);
      if (x2 > x1 && y2 > y1) {
        rawBoxes.push({
          x: x1,
          y: y1,
          width: x2 - x1,
          height: y2 - y1,
          score: faceScore,
        });
      }
    }
  }

  const finalBoxes = nms(rawBoxes, 0.35);
  const recInputName = recognizerSession.inputNames[0];
  const recOutputName = recognizerSession.outputNames[0];

  const faces: DetectedFace[] = [];
  for (const box of finalBoxes) {
    const faceTensor = cropFaceToRecognizerTensor(img, box);
    const recResult = await recognizerSession.run({
      [recInputName]: faceTensor,
    });
    const rawEmbedding = recResult[recOutputName].data as Float32Array;
    faces.push({
      box,
      embedding: l2Normalize(rawEmbedding),
    });
  }

  return {
    faces,
    inferenceMs: Math.round(performance.now() - t0),
  };
}
