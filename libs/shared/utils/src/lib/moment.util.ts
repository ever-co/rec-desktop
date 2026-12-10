import 'moment-duration-format';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
//@ts-ignore
import momentDefault, * as momentNamespace from 'moment-timezone';

// moment-timezone is CommonJS. Bundlers and esModuleInterop expose it as the
// default export; TypeScript's CommonJS output without esModuleInterop (the
// jest transform) does not, so fall back to the module itself.
const moment: typeof momentDefault =
  momentDefault ?? (momentNamespace as unknown as typeof momentDefault);

moment.updateLocale('en', {
  week: {
    dow: 1,
  },
});

export { moment };
