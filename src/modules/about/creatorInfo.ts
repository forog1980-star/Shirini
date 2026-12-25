import { toPersianDigits } from '../../lib/numbers/persian.ts';

export interface CreatorInfo {
  pageTitle: string;
  pageTitleEn: string;
  headline: string;
  headlineEn: string;
  organization: string;
  organizationEn: string;
  creatorName: string;
  creatorNameEn: string;
  phone: string;
  phoneFa: string;
  email: string;
  country: string;
  countryEn: string;
  logoPath: string;
  logoAlt: string;
}

const PHONE_RAW = '09198675179';

export const CREATOR_INFO: CreatorInfo = {
  pageTitle: 'درباره ما',
  pageTitleEn: 'About Us',
  headline: 'تولید و توسعه توسط گروه نرم‌افزاری آسان‌ساز',
  headlineEn: 'Developed by Asan saz',
  organization: 'گروه نرم‌افزاری آسان‌ساز',
  organizationEn: 'Asan saz',
  creatorName: 'مهدی عباسی',
  creatorNameEn: 'Mahdi Abbasi',
  phone: PHONE_RAW,
  phoneFa: toPersianDigits(PHONE_RAW),
  email: 'mahdyabbasy@yahoo.com',
  country: 'ایران',
  countryEn: 'Iran',
  logoPath: '/assets/aistudio/step_382_media_0_ff3d8c74.webp',
  logoAlt: 'لوگوی رسمی گروه نرم‌افزاری آسان‌ساز',
};
