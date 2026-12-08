import { BeneficiaryEditor } from "../../../../../features/destinations/beneficiary-editor";

export default async function EditBeneficiaryPage({ params }: { params: Promise<{ beneficiaryId: string }> }) {
  return <BeneficiaryEditor mode="edit" id={(await params).beneficiaryId} />;
}
