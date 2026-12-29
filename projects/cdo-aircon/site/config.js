// I-edit lang ang file na ito. Ang presyo, GCash at schedule settings ay nasa Code.gs (Apps Script).
window.CONFIG = {
  API_URL: '',                       // i-paste ang Web app URL mula sa Apps Script (nagtatapos sa /exec)
  BUSINESS: 'CDO Aircon Care',
  BY: 'Fresh Start Cleaning Services', // lalabas na "by ..." (blangko = hindi lalabas)
  PHONE: '',                         // hal. '0917 123 4567' (blangko = hindi lalabas)
  VIBER: '',                         // hal. '0917 123 4567' (blangko = hindi lalabas)
  MESSENGER: 'https://m.me/freshstartcleaningservicescdo', // kapag may laman, lalabas ang Messenger sa form
  FACEBOOK: 'https://www.facebook.com/freshstartcleaningservicescdo/', // blangko = hindi lalabas
  EMAIL: '',
  // "From ₱___" sa ilalim ng bawat klase ng aircon. null = hindi lalabas.
  FROM_PRICE: { window: null, split: null, floor: null, cassette: null }
};
