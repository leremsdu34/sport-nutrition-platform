import { describe, expect, it } from 'vitest';
import { forecastUrl, geocodingUrl, parseForecast, parsePlaces, weatherLabel } from './weather';

describe('météo Open-Meteo', () => {
  it('construit les adresses sans clé', () => {
    const u = new URL(forecastUrl({ latitude: 43.61092, longitude: 3.87723 }, 'Europe/Paris'));
    expect(u.host).toBe('api.open-meteo.com');
    expect(u.searchParams.get('timezone')).toBe('Europe/Paris');
    expect(u.searchParams.get('daily')).toContain('weather_code');
    expect(new URL(geocodingUrl(' Montpellier ')).searchParams.get('name')).toBe('Montpellier');
  });

  it('lit les prévisions en ignorant les lignes incomplètes', () => {
    expect(
      parseForecast({
        daily: {
          time: ['2026-12-12', '2026-12-13', 'x'],
          weather_code: [61, null, 0],
          temperature_2m_max: [12.1, 10],
          temperature_2m_min: [4.2, 3],
          precipitation_probability_max: [80, 10],
        },
      }),
    ).toEqual([{ date: '2026-12-12', code: 61, tempMax: 12.1, tempMin: 4.2, rainChance: 80 }]);
    expect(parseForecast({ error: true })).toEqual([]);
  });

  it('lit les villes trouvées', () => {
    expect(
      parsePlaces({
        results: [
          {
            name: 'Montpellier',
            latitude: 43.6,
            longitude: 3.88,
            admin1: 'Occitanie',
            country: 'France',
          },
          { name: 'Sans coordonnées' },
        ],
      }),
    ).toEqual([
      {
        name: 'Montpellier',
        latitude: 43.6,
        longitude: 3.88,
        label: 'Montpellier, Occitanie, France',
      },
    ]);
    expect(parsePlaces({})).toEqual([]);
  });

  it('donne un emoji pour chaque famille de code', () => {
    expect(weatherLabel(95).emoji).toBe('⛈️');
    expect(weatherLabel(73).label).toBe('Neige');
    expect(weatherLabel(1234).label).toBe('Météo');
  });
});
