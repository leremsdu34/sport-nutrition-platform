import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type RefObject,
} from 'react';
import {
  Keyboard,
  Platform,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  View,
} from 'react-native';

/**
 * Zone de saisie toujours visible au-dessus du clavier (demande de Remi du 09/12/2026).
 * Android affiche l'app bord à bord : la fenêtre n'est plus redimensionnée quand le clavier
 * s'ouvre, qui recouvrait alors les champs du bas (message au coach, quantités…). Sans module
 * natif (compatible avec une mise à jour OTA) :
 *  - on mesure la part de la zone de défilement couverte par le clavier et on l'ajoute en marge
 *    basse, pour pouvoir faire défiler jusqu'au dernier champ ;
 *  - on fait défiler juste assez pour que le champ actif reste au-dessus du clavier, à
 *    l'ouverture du clavier, au focus d'un autre champ et quand un champ s'agrandit.
 */

/** Espace laissé entre le bas du champ et le haut du clavier. */
const KEYBOARD_MARGIN = 24;

const RevealContext = createContext<() => void>(() => undefined);

/** À appeler au focus d'un champ (ou quand il grandit) : le ramène au-dessus du clavier. */
export const useRevealFocusedInput = () => useContext(RevealContext);
export const KeyboardRevealProvider = RevealContext.Provider;

/** Zone de défilement de l'écran (cadre, défilement, position), pour y ramener un élément. */
export interface ScreenScroll {
  frameRef: RefObject<ComponentRef<typeof View> | null>;
  scrollRef: RefObject<ComponentRef<typeof ScrollView> | null>;
  offset: RefObject<number>;
}

const ScrollContext = createContext<ScreenScroll | null>(null);
export const ScreenScrollProvider = ScrollContext.Provider;
export const useScreenScroll = () => useContext(ScrollContext);

export function useKeyboardAwareScroll() {
  const frameRef = useRef<ComponentRef<typeof View>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const keyboardTop = useRef<number | null>(null);
  const [inset, setInset] = useState(0);

  const reveal = useCallback(() => {
    // Laisse le temps à la marge basse et au champ d'être mis en page.
    setTimeout(() => {
      const top = keyboardTop.current;
      const input = TextInput.State.currentlyFocusedInput();
      if (top == null || !input) return;
      input.measureInWindow((_x, y, _w, h) => {
        const overflow = y + h + KEYBOARD_MARGIN - top;
        if (overflow > 0)
          scrollRef.current?.scrollTo({ y: offset.current + overflow, animated: true });
      });
    }, 60);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const top = e.endCoordinates.screenY;
      keyboardTop.current = top;
      const frame = frameRef.current;
      if (!frame) return;
      frame.measureInWindow((_x, y, _w, h) => {
        setInset(Math.max(0, Math.round(y + h - top)));
        reveal();
      });
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      keyboardTop.current = null;
      setInset(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [reveal]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);

  const scroll = useMemo<ScreenScroll>(() => ({ frameRef, scrollRef, offset }), []);

  return { frameRef, scrollRef, inset, onScroll, reveal, scroll };
}
