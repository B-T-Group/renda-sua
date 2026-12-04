import { useWindowDimensions } from 'react-native';
import { homeLayoutFor, type HomeLayoutMode } from '../utils/tabletLayout';

/** Reactive: follows rotation and split-screen resizing. */
export function useHomeLayout(): HomeLayoutMode {
  const { width, height } = useWindowDimensions();
  return homeLayoutFor(width, height);
}
