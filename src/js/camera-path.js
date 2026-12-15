import { CatmullRomCurve3, Matrix4, Quaternion, Vector3 } from 'three';

// Маршрут камери. Точки 0–4: лампа, далі — станції секцій (STATIONS).
const POINTS = [
  [0, 0, 9],
  [0, 0, 4],
  [0, -0.05, 1.55],
  [0, -0.1, 0.1],
  [0, 0, -5],
  [2, 0.6, -20],
  [-2.5, 1.6, -36],
  [2.5, -0.8, -52],
  [-2, 0.8, -68],
  [2, 1.6, -84],
  [0, 0, -100],
  [0, 0, -117],
  [0, 0, -134],
];
const LAST = POINTS.length - 1;

export const START_DISTANCE = POINTS[0][2];
export const curve = new CatmullRomCurve3(
  POINTS.map(p => new Vector3(...p)),
  false,
  'catmullrom',
  0.4
);

const target = new Vector3();
const matrix = new Matrix4();
const up = new Vector3(0, 1, 0);

// Позиція й поворот камери в точці маршруту u
export const getPose = (u, position = new Vector3(), quaternion = new Quaternion()) => {
  curve.getPoint(Math.min(1, u / LAST), position);
  curve.getPoint(Math.min(1, (u + 0.5) / LAST), target);
  matrix.lookAt(position, target, up);
  quaternion.setFromRotationMatrix(matrix);
  return { position, quaternion };
};
