// Telepítésenkénti beállítások. A Google OAuth kliensazonosító nyilvános adat, nem titok.
export const CONFIG = {
  // Google Cloud Console → Google Auth Platform → Clients → Web application → Client ID
  googleClientId: '',
  // Pro funkciók. Fizetés még nincs beépítve, ezért egyelőre mindenkinek nyitva.
  proUnlocked: true,
};

export const isPro = () => CONFIG.proUnlocked || localStorage.getItem('kaloria.pro') === '1';
