import type { PlaceSuggestion, WeatherPlace } from '@tandem/domain';
import { Button, Text } from '@tandem/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { TextField } from '@/components/TextField';

import { searchPlaces } from './weather';

/** Choix de la ville de la météo du résumé du matin (recherche Open-Meteo, sans clé). */
export function WeatherPlacePicker({
  value,
  onChange,
}: {
  value: WeatherPlace | null;
  onChange: (place: WeatherPlace | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSuggestion[] | null>(null);
  const [state, setState] = useState<'idle' | 'searching' | 'error'>('idle');

  const search = async () => {
    setState('searching');
    try {
      setResults(await searchPlaces(query));
      setState('idle');
    } catch {
      setResults(null);
      setState('error');
    }
  };

  if (value) {
    return (
      <View className="gap-s8">
        <Text>Météo de : {value.name}</Text>
        <Button label="Changer de ville" variant="secondary" onPress={() => onChange(null)} />
      </View>
    );
  }

  return (
    <View className="gap-s8">
      <TextField
        label="Ville pour la météo du matin"
        placeholder="Ex. Montpellier"
        value={query}
        onChangeText={(t) => {
          setQuery(t);
          setResults(null);
        }}
        returnKeyType="search"
        onSubmitEditing={() => void search()}
      />
      <Button
        label={state === 'searching' ? 'Recherche…' : 'Chercher la ville'}
        variant="outline"
        disabled={query.trim().length < 2 || state === 'searching'}
        onPress={() => void search()}
      />
      {state === 'error' ? (
        <Text variant="caption" className="text-error">
          Service météo injoignable, réessaie plus tard.
        </Text>
      ) : null}
      {results && !results.length ? <Text variant="caption">Aucune ville trouvée.</Text> : null}
      {results?.map((r) => (
        <Button
          key={`${r.latitude},${r.longitude}`}
          label={r.label}
          variant="secondary"
          onPress={() => {
            onChange({ name: r.name, latitude: r.latitude, longitude: r.longitude });
            setResults(null);
            setQuery('');
          }}
        />
      ))}
    </View>
  );
}
