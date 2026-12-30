import clubKick909Url from './club_kick_909.wav?url';
import clubClap909Url from './club_clap_909.wav?url';
import clubHatClosedUrl from './club_hat_closed.wav?url';
import clubHatOpenUrl from './club_hat_open.wav?url';
import clubSnareUkUrl from './club_snare_uk.wav?url';
import oiiaOUrl from './oiia_o.wav?url';
import oiiaIUrl from './oiia_i.wav?url';
import oiiaAUrl from './oiia_a.wav?url';

export const CLUB_SAMPLE_URLS = {
  kick909: clubKick909Url,
  clap909: clubClap909Url,
  hatClosed: clubHatClosedUrl,
  hatOpen: clubHatOpenUrl,
  snareUk: clubSnareUkUrl
} as const;

export const OIIA_SAMPLE_URLS = {
  O: oiiaOUrl,
  I: oiiaIUrl,
  A: oiiaAUrl
} as const;
