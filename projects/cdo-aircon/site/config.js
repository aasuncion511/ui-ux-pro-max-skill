// I-edit lang ang file na ito. Ang presyo, GCash at schedule settings ay nasa Code.gs (Apps Script).
window.CONFIG = {
  API_URL: '',                       // i-paste ang Web app URL mula sa Apps Script (nagtatapos sa /exec)
  BUSINESS: 'Fresh Start Aircon',
  PHONE: '',                         // hal. '0917 123 4567' (blangko = hindi lalabas)
  MESSENGER: '',                     // hal. 'https://m.me/pangalan-ng-page'
  EMAIL: '',
  // "Mula ₱___" sa ilalim ng bawat klase ng aircon. null = hindi lalabas.
  FROM_PRICE: { window: null, split: null, floor: null, cassette: null }
};
