import { BeneficiaryEditor } from "../../../../../features/destinations/beneficiary-editor";

export default async function ChangeBeneficiaryBankPage({ params }: { params: Promise<{ beneficiaryId: string }> }) {
  return <BeneficiaryEditor mode="bank" id={(await params).beneficiaryId} />;
}
