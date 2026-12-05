import { lookupOffProduct, normalizeGtin, offNeedsReview } from '@tandem/integrations';
import { Button, Card, Text } from '@tandem/ui';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { foodItemInputSchema } from '@tandem/validation';
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { TextField } from '@/components/TextField';
import { nutritionKeys, useNutritionService } from '@/features/nutrition/hooks';
import { addParams, type AddParams } from '@/features/nutrition/params';
import { useFoodDraft } from '@/features/nutrition/pick';
import { ErrorText, SportScreen } from '@/features/sport/components';

type State =
  | { step: 'scan' }
  | { step: 'looking'; code: string }
  | { step: 'not_found'; code: string }
  | { step: 'error'; code: string; message: string };

/**
 * Scan d'un code-barres (cahier § 7.1). Le produit est d'abord cherché parmi tes aliments,
 * puis sur Open Food Facts ; ses valeurs sont toujours vérifiées avant d'être enregistrées.
 * Saisie manuelle du code possible partout (et seule possibilité sur le web).
 */
export default function ScannerScreen() {
  // `code` : produit choisi dans la recherche par mots-clés, relu ici comme un code scanné.
  const params = useLocalSearchParams<AddParams & { code?: string }>();
  const shared = addParams(params);
  const router = useRouter();
  const service = useNutritionService();
  const qc = useQueryClient();
  const [state, setState] = useState<State>(
    params.code ? { step: 'looking', code: params.code } : { step: 'scan' },
  );
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const busy = useRef(false);

  const handle = async (raw: string) => {
    if (busy.current || !service) return;
    const code = normalizeGtin(raw);
    if (!code) {
      setManualError('Ce code-barres n’est pas valide (8 à 14 chiffres, clé de contrôle).');
      return;
    }
    busy.current = true;
    setManualError(null);
    setState({ step: 'looking', code });
    try {
      const own = await service.findOwnByBarcode(code);
      if (own) {
        router.replace({ pathname: '/nutrition/quantite', params: { ...shared, foodId: own.id } });
        return;
      }
      const res = await lookupOffProduct(code, (url, init) => fetch(url, init), {
        withUserAgent: Platform.OS !== 'web',
      });
      if (res.status === 'found') {
        // Étiquette complète : le produit est enregistré tel quel, on passe à la quantité.
        // Il reste modifiable depuis l'écran de quantité (« Modifier les valeurs »).
        const input = offNeedsReview(res.food)
          ? null
          : foodItemInputSchema.safeParse({
              source_code: 'off',
              barcode: res.food.barcode,
              name: res.food.name,
              brand: res.food.brand,
              category: null,
              basis: res.food.basis,
              density_g_per_ml: null,
              ...res.food.nutrients,
            });
        if (input?.success) {
          const food = await service.createFood(input.data);
          void qc.invalidateQueries({ queryKey: nutritionKeys.all });
          router.replace({ pathname: '/nutrition/quantite', params: { ...shared, foodId: food.id } });
          return;
        }
        useFoodDraft.setState({
          draft: {
            barcode: res.food.barcode,
            source: 'off',
            name: res.food.name,
            brand: res.food.brand,
            basis: res.food.basis,
            nutrients: res.food.nutrients,
            missing: res.food.missing,
            perServingOnly: res.food.perServingOnly,
          },
        });
        router.replace({ pathname: '/nutrition/aliment', params: { ...shared, draft: '1' } });
        return;
      }
      setState(
        res.status === 'error'
          ? { step: 'error', code, message: res.message }
          : { step: 'not_found', code },
      );
    } catch {
      setState({ step: 'error', code, message: 'La recherche a échoué.' });
    } finally {
      busy.current = false;
    }
  };

  const fromSearch = useRef(false);
  useEffect(() => {
    if (!params.code || !service || fromSearch.current) return;
    fromSearch.current = true;
    void handle(params.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule lecture du code reçu
  }, [params.code, service]);

  const createManually = (code: string) => {
    useFoodDraft.setState({
      draft: {
        barcode: code,
        source: 'user',
        name: '',
        brand: null,
        basis: 'g',
        nutrients: null,
        missing: [],
        perServingOnly: false,
      },
    });
    router.replace({ pathname: '/nutrition/aliment', params: { ...shared, draft: '1' } });
  };

  return (
    <SportScreen title={params.code ? 'Produit du commerce' : 'Scanner un code-barres'}>
      {state.step === 'scan' ? (
        Platform.OS === 'web' ? (
          <Text variant="secondary">Sur le web, saisis les chiffres sous le code-barres.</Text>
        ) : (
          <Camera onCode={(c) => void handle(c)} />
        )
      ) : null}
      {state.step === 'looking' ? (
        <Card className="items-center gap-s8">
          <ActivityIndicator accessibilityLabel="Recherche du produit" />
          <Text variant="secondary">Recherche du produit {state.code}…</Text>
        </Card>
      ) : null}
      {state.step === 'not_found' || state.step === 'error' ? (
        <Card className="gap-s12">
          <Text variant="heading" accessibilityRole="alert">
            {state.step === 'not_found'
              ? 'Produit introuvable sur Open Food Facts'
              : state.message}
          </Text>
          <Text variant="secondary">
            Tu peux créer l’aliment avec les valeurs de l’étiquette : il sera retrouvé au prochain scan.
          </Text>
          <Button label="Créer cet aliment" variant="nutrition" onPress={() => createManually(state.code)} />
          <Button label="Scanner un autre produit" variant="outline" onPress={() => setState({ step: 'scan' })} />
        </Card>
      ) : null}
      {state.step === 'scan' ? (
        <Card className="gap-s8">
          <TextField
            label="Code-barres"
            value={manual}
            onChangeText={setManual}
            keyboardType="number-pad"
            placeholder="3017620422003"
            maxLength={14}
          />
          <ErrorText message={manualError} />
          <Button label="Rechercher ce code" variant="secondary" onPress={() => void handle(manual)} />
        </Card>
      ) : null}
      <Text variant="caption">
        Le code-barres est envoyé à Open Food Facts (base collaborative, licence ODbL) pour trouver le
        produit ; rien d’autre ne quitte ton téléphone. Les valeurs proviennent de l’étiquette : si
        certaines manquent, tu les complètes avant d’ajouter le produit.
      </Text>
    </SportScreen>
  );
}

function Camera({ onCode }: { onCode: (code: string) => void }) {
  const [permission, request] = useCameraPermissions();
  if (!permission) return <ActivityIndicator accessibilityLabel="Accès à l’appareil photo" />;
  if (!permission.granted)
    return (
      <Card className="gap-s8">
        <Text variant="secondary">
          L’appareil photo sert uniquement à lire le code-barres ; aucune image n’est enregistrée.
        </Text>
        {permission.canAskAgain ? (
          <Button label="Autoriser l’appareil photo" variant="nutrition" onPress={() => void request()} />
        ) : (
          <Text variant="caption">Accès refusé : active-le dans les réglages, ou saisis le code ci-dessous.</Text>
        )}
      </Card>
    );
  return (
    <View
      className="h-[280px] overflow-hidden rounded-card"
      accessibilityLabel="Viseur : place le code-barres dans le cadre"
    >
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
        onBarcodeScanned={(r: BarcodeScanningResult) => onCode(r.data)}
      />
    </View>
  );
}
