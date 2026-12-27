// Telepítésenkénti beállítások. A Google OAuth kliensazonosító nyilvános adat, nem titok.
export const CONFIG = {
  // Google Cloud Console → Google Auth Platform → Clients → Web application → Client ID
  googleClientId: '669257261010-1p0q2drrftt1t3irhimk411hc5iu76jl.apps.googleusercontent.com',
  // Pro funkciók. Fizetés még nincs beépítve, ezért egyelőre mindenkinek nyitva.
  proUnlocked: true,
};

export const isPro = () => CONFIG.proUnlocked || localStorage.getItem('kaloria.pro') === '1';
