import { Box } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';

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
  const theme = useTheme();
  const rentalX = PICKUP_X + PICKUP_W;
  const rentalW = BUFFER_X - rentalX;
  const caption = { fontSize: 9, fill: theme.palette.text.secondary, textAnchor: 'middle' as const };
  return (
    <Box
      component="svg"
      role="img"
      aria-label={props.label}
      viewBox={`0 0 ${WIDTH} 48`}
      sx={{ width: '100%', maxWidth: 360, height: 'auto', display: 'block' }}
    >
      <rect x={PICKUP_X} y={BAR_Y} width={WIDTH - 16} height={BAR_H} rx={7} fill={alpha(theme.palette.primary.main, 0.18)} />
      <rect x={PICKUP_X} y={BAR_Y} width={PICKUP_W} height={BAR_H} rx={7} fill={theme.palette.success.main} />
      {props.bufferHours > 0 ? (
        <rect x={BUFFER_X} y={BAR_Y} width={BUFFER_W} height={BAR_H} rx={7} fill={theme.palette.warning.main} />
      ) : null}
      <circle cx={PICKUP_X + 2} cy={BAR_Y + BAR_H / 2} r={5} fill={theme.palette.primary.main} />
      <circle cx={BUFFER_X} cy={BAR_Y + BAR_H / 2} r={5} fill={theme.palette.primary.main} />
      <text x={PICKUP_X + PICKUP_W / 2} y={10} {...caption}>{`+${props.pickupHours} h`}</text>
      {props.bufferHours > 0 ? (
        <text x={BUFFER_X + BUFFER_W / 2} y={10} {...caption}>{`+${props.bufferHours} h`}</text>
      ) : null}
      <text x={PICKUP_X + PICKUP_W / 2} y={42} {...caption}>{props.pickupCaption}</text>
      <text x={rentalX + rentalW / 2} y={42} {...caption}>{props.rentalCaption}</text>
      <text x={BUFFER_X + BUFFER_W / 2} y={42} {...caption}>{props.bufferCaption}</text>
    </Box>
  );
}
