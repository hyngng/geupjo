import {
  faBox, faBuilding, faBuildingColumns, faCakeCandles, faCar, faCreditCard,
  faEnvelope, faGlobe, faGraduationCap, faHouse, faIdCard, faKey, faList, faPassport,
  faPhone, faGear, faPlus, faShieldHalved, faUser, faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { PiiType } from '../shared/types';

export const PII_ICON = {
  rrn: faIdCard,
  passport: faPassport,
  card: faCreditCard,
  account: faBuildingColumns,
  phone: faPhone,
  email: faEnvelope,
  vehicle: faCar,
  apiKey: faKey,
  name: faUser,
  address: faHouse,
  company: faBuilding,
  school: faGraduationCap,
  invoice: faBox,
  birthdate: faCakeCandles,
} satisfies Record<PiiType, typeof faIdCard>;

export const APP_ICON = {
  shield: faShieldHalved,
  settings: faGear,
  plus: faPlus,
  remove: faXmark,
  list: faList,
  globe: faGlobe,
};

export { FontAwesomeIcon };
