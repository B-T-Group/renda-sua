import Svg, { Circle, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';

interface Props {
  pickupHours: number;
  bufferHours: number;
  label: string;
  /** Short captions under each segment, already translated. */
  pickupCaption: string;
  rentalCaption: string;
  bufferCaption: string;
}

const WIDTH = 300;
const BAR_Y = 14;
const BAR_H = 14;
const PICKUP_X = 8;
const PICKUP_W = 70;
const BUFFER_W = 70;
const BUFFER_X = WIDTH - 8 - BUFFER_W;

/** Start → pickup window → rental → return due → grace and turnaround, on one line. */
export function RentalBufferTimelineIllustration(props: Props) {
  const { colors } = useTheme();
  const rentalX = PICKUP_X + PICKUP_W;
  const rentalW = BUFFER_X - rentalX;
  const caption = { fontSize: 9, fill: colors.text.secondary, textAnchor: 'middle' as const };
  return (
    <Svg accessibilityRole="image" accessibilityLabel={props.label} width="100%" height={56} viewBox={`0 0 ${WIDTH} 48`}>
      <Rect x={PICKUP_X} y={BAR_Y} width={WIDTH - 16} height={BAR_H} rx={7} fill={colors.primary.main} opacity={0.18} />
      <Rect x={PICKUP_X} y={BAR_Y} width={PICKUP_W} height={BAR_H} rx={7} fill={colors.success.main} />
      {props.bufferHours > 0 ? (
        <Rect x={BUFFER_X} y={BAR_Y} width={BUFFER_W} height={BAR_H} rx={7} fill={colors.warning.main} />
      ) : null}
      <Circle cx={PICKUP_X + 2} cy={BAR_Y + BAR_H / 2} r={5} fill={colors.primary.main} />
      <Circle cx={BUFFER_X} cy={BAR_Y + BAR_H / 2} r={5} fill={colors.primary.main} />
      <SvgText x={PICKUP_X + PICKUP_W / 2} y={10} {...caption}>{`+${props.pickupHours} h`}</SvgText>
      {props.bufferHours > 0 ? (
        <SvgText x={BUFFER_X + BUFFER_W / 2} y={10} {...caption}>{`+${props.bufferHours} h`}</SvgText>
      ) : null}
      <SvgText x={PICKUP_X + PICKUP_W / 2} y={42} {...caption}>{props.pickupCaption}</SvgText>
      <SvgText x={rentalX + rentalW / 2} y={42} {...caption}>{props.rentalCaption}</SvgText>
      <SvgText x={BUFFER_X + BUFFER_W / 2} y={42} {...caption}>{props.bufferCaption}</SvgText>
    </Svg>
  );
}
