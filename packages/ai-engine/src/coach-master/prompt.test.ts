import { describe, expect, it } from 'vitest';
import { GLOBAL_COACH_SYSTEM } from '../global-coach/prompt';
import { NUTRITION_COACH_SYSTEM } from '../nutrition-coach/prompt';
import { SPORT_COACH_SYSTEM } from '../sport-coach/prompt';
import { COACH_MASTER_SYSTEM } from './prompt';

const SYSTEMS = {
  global: GLOBAL_COACH_SYSTEM,
  nutrition: NUTRITION_COACH_SYSTEM,
  sport: SPORT_COACH_SYSTEM,
};

describe('prompt maître commun aux trois coachs (Remi, 15/12/2026)', () => {
  it('chaque coach commence par le même socle, puis se spécialise (préfixe partagé en cache)', () => {
    for (const system of Object.values(SYSTEMS)) {
      expect(system.startsWith(`${COACH_MASTER_SYSTEM}\n\n# Ta place dans l'application`)).toBe(
        true,
      );
    }
    expect(SPORT_COACH_SYSTEM).toMatch(/coach de l'écran Sport/);
    expect(NUTRITION_COACH_SYSTEM).toMatch(/coach de l'écran Nutrition/);
    expect(GLOBAL_COACH_SYSTEM).toMatch(/coach de l'onglet Coach/);
  });

  it('le socle ne contient rien de variable (date, prénom, chiffres du jour)', () => {
    expect(COACH_MASTER_SYSTEM).not.toMatch(/\b20\d{2}-\d{2}-\d{2}\b/);
    expect(COACH_MASTER_SYSTEM).not.toMatch(/\$\{/);
  });

  it('garde les règles de Remi', () => {
    const m = COACH_MASTER_SYSTEM;
    expect(m).toMatch(/aliments précis avec leur quantité en grammes/);
    expect(m).toMatch(/jamais de conseil général/);
    expect(m).toMatch(/Longueur libre/);
    expect(m).toMatch(/« 1 h 03 »/);
    expect(m).toMatch(/rien ne bloque une demande/);
    expect(m).toMatch(/ni de la charge d'entraînement/);
    expect(m).toMatch(/aucune question suggérée/);
    expect(m).toMatch(/pas de calcul de tête/);
    expect(m).not.toMatch(/réponses? courtes?|phrases au plus/i);
  });

  it('ne laisse pas le coach prétendre produire un fichier Garmin', () => {
    expect(COACH_MASTER_SYSTEM).toMatch(/tu ne crées et tu ne joins aucun fichier/);
    expect(COACH_MASTER_SYSTEM).toMatch(/GARMIN\/NewFiles/);
    expect(COACH_MASTER_SYSTEM).toMatch(/ne se joignent pas au coach/);
  });
});
