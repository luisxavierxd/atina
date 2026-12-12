// Simulación de alumnos para validar el motor antes de escribir contenido real (F1).
import { kalmanUpdate, pCorrect } from '../irt';
import { calibrateItems, eapTheta, jointCalibrate, type Response } from '../calibrate';
import { gaussian, mulberry32 } from '../rng';

export interface SimOptions {
  students: number;
  itemsPerSkill: number;
  bankSize: number;
  /** Probabilidad objetivo al elegir reactivo (0.775 = zona de aprendizaje; 0.5 = máxima información). */
  target: number;
  seed: number;
  /** Desviación del error de las b del autor (0 = b conocidas). */
  authorError: number;
}

export interface SimResult {
  /** RMSE de θ̂ tras k reactivos, k = 1..itemsPerSkill. */
  rmseByStep: number[];
  /** σ media reportada por el modelo tras k reactivos. */
  sigmaByStep: number[];
  rmseTheta: number;
  /** RMSE de θ por EAP exacta (cuadrícula) con las mismas respuestas. */
  rmseThetaEAP: number;
  /** RMSE de b recuperada por calibración contra b real. */
  rmseB: number;
  /** RMSE de b tras la recalibración conjunta mensual. */
  rmseBJoint: number;
  rmseAuthorB: number;
  calibratedItems: number;
}

const rmse = (xs: number[]) => Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / xs.length);

export function simulate(o: SimOptions): SimResult {
  const rng = mulberry32(o.seed);
  const trueB = Array.from({ length: o.bankSize }, () => 1.2 * gaussian(rng));
  // Las dificultades iniciales del autor tienen error ~N(0, 0.5).
  const authorB = trueB.map((b) => b + o.authorError * gaussian(rng));
  const errs: number[][] = Array.from({ length: o.itemsPerSkill }, () => []);
  const sig: number[][] = Array.from({ length: o.itemsPerSkill }, () => []);
  const log: { student: number; item: number; y: 0 | 1 }[] = [];
  const finalTheta: number[] = [];
  const eapErr: number[] = [];

  for (let s = 0; s < o.students; s++) {
    const theta = gaussian(rng);
    let st = { mu: 0, sigma: 1 };
    const mine: { b: number; y: 0 | 1 }[] = [];
    const used = new Set<number>();
    for (let k = 0; k < o.itemsPerSkill; k++) {
      // Elegir el reactivo cuya P (con b del autor) esté más cerca del objetivo.
      let best = -1, bestD = Infinity;
      for (let i = 0; i < o.bankSize; i++) {
        if (used.has(i)) continue;
        const d = Math.abs(pCorrect(st.mu, authorB[i]) - o.target) + 0.02 * rng();
        if (d < bestD) { bestD = d; best = i; }
      }
      used.add(best);
      const y: 0 | 1 = rng() < pCorrect(theta, trueB[best]) ? 1 : 0;
      st = kalmanUpdate(st, authorB[best], y);
      mine.push({ b: authorB[best], y });
      log.push({ student: s, item: best, y });
      errs[k].push(st.mu - theta);
      sig[k].push(st.sigma);
    }
    finalTheta.push(st.mu);
    eapErr.push(eapTheta(mine).mu - theta);
  }

  const responses: Response[] = log.map((r) => ({ itemId: String(r.item), theta: finalTheta[r.student], y: r.y }));
  const cal = calibrateItems(responses, (id) => authorB[Number(id)]);
  const bErr: number[] = [];
  const aErr: number[] = [];
  for (const [id, c] of cal) if (c.n >= 30) {
    bErr.push(c.b - trueB[Number(id)]);
    aErr.push(authorB[Number(id)] - trueB[Number(id)]);
  }
  const joint = jointCalibrate(log.map((r) => ({ session: String(r.student), itemId: String(r.item), y: r.y })), (id) => authorB[Number(id)]);
  const jErr: number[] = [];
  for (const [id, c] of joint) if (c.n >= 30) jErr.push(c.b - trueB[Number(id)]);

  const rmseByStep = errs.map(rmse);
  return {
    rmseByStep,
    sigmaByStep: sig.map((xs) => xs.reduce((a, x) => a + x, 0) / xs.length),
    rmseTheta: rmseByStep[rmseByStep.length - 1],
    rmseThetaEAP: rmse(eapErr),
    rmseB: rmse(bErr),
    rmseBJoint: rmse(jErr),
    rmseAuthorB: rmse(aErr),
    calibratedItems: bErr.length,
  };
}
