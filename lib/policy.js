/* سياسة كل قطاع: إيه اللي بيتوقف (block) وإيه اللي بيتحذّر منه بس (warn).
   الفرد ليه سياسته الشخصية، ومش قطاع — عشان كده 'personal' مش في SECTORS. */

export const SECTOR_AR = {
  clinic: 'عيادة',
  lab: 'معمل',
  law: 'مكتب محاماة',
  accounting: 'مكتب محاسبة',
  general: 'جهة عامة',
  personal: 'حساب فردي'
};

const POLICY = {
  clinic: {
    block: ['national_id', 'mobile', 'landline', 'insurance', 'diagnosis', 'test_result', 'card', 'iban'],
    warn: ['person_name', 'address', 'doctor', 'email']
  },
  lab: {
    block: ['national_id', 'mobile', 'insurance', 'test_result', 'diagnosis', 'card', 'iban'],
    warn: ['person_name', 'address', 'doctor', 'email']
  },
  law: {
    block: ['case_number', 'power_of_attorney', 'national_id', 'mobile', 'card', 'iban'],
    warn: ['person_name', 'address', 'company_name', 'email']
  },
  accounting: {
    block: ['tax_card', 'commercial_register', 'iban', 'card', 'national_id'],
    warn: ['company_name', 'person_name', 'address', 'mobile', 'email']
  },
  general: {
    block: ['national_id', 'card', 'iban'],
    warn: ['mobile', 'landline', 'address', 'person_name', 'email', 'sensitive']
  },
  personal: {
    block: ['national_id', 'card', 'iban'],
    warn: ['mobile', 'landline', 'address', 'person_name', 'email', 'sensitive']
  }
};

export function policyFor(sector) {
  const p = POLICY[sector] || POLICY.general;
  return { sector: sector, block: p.block.slice(), warn: p.warn.slice() };
}
