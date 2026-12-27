// The outlines of lib/pose as the example in an empty photo box.
import { type Kind, POSES, type Pose } from '../../lib/pose/index.ts';

const BUST =
  'M0 243.5C20 238.5 57 229 62 213.5C65 204 62.5 180 59.5 160H140.5C137.5 180 135 204 138 213.5C143 229 180 238.5 200 243.5V300H0Z';
/** The same pose as a grey figure on a tile. */
export const PosePicture = ({ kind }: { kind: Kind }) => (
  <svg
    viewBox="0 0 200 300"
    preserveAspectRatio={kind === 'face' ? 'xMidYMax slice' : undefined}
    className="absolute inset-0 size-full"
    fill="none"
    strokeLinecap="round"
    aria-hidden="true"
  >
    {kind === 'face' ? <FaceFigure /> : <StandingFigure pose={POSES[kind]} />}
  </svg>
);

const FaceFigure = () => (
  <>
    <path d={BUST} fill="#cfcfcf" />
    <path d={POSES.face.edge} fill="#dcdcdc" stroke="#a6a6a6" strokeWidth="1.5" />
    <path d="M78 118H90M110 118H122" stroke="#a6a6a6" strokeWidth="1.5" />
  </>
);

const StandingFigure = ({ pose }: { pose: Pose }) => (
  <>
    <path d="M30 281H170" stroke="#a6a6a6" strokeOpacity=".6" strokeWidth="1.2" />
    <path d={pose.edge} fill="#cfcfcf" stroke="#a6a6a6" strokeWidth="1.5" strokeLinejoin="round" />
    <path d={pose.inner} stroke="#a6a6a6" strokeWidth="1.2" />
  </>
);
