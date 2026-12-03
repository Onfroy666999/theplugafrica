import { ListingExtras } from "@/components/business/ListingExtras";
import { requireOwner } from "@/lib/business-owner";
import { loadExtras } from "@/lib/listing-extras";
import { saveMyDetails, saveMyPractical, saveMyPriceList } from "../../actions";
import { PageTitle } from "../parts";

/** Prices & details (issue #175, canvas board L): the price list, the category's questions, hours and payment. */
export default async function Prices() {
  const { business: b, viewer } = await requireOwner("/business/prices");
  const data = await loadExtras(b.id);
  return (
    <div className="space-y-5">
      <PageTitle title="Prices & details" sub="What customers see under Prices and About on your listing. Changes go live when you save." />
      <ListingExtras data={data} readOnly={Boolean(viewer)} save={{ prices: saveMyPriceList, details: saveMyDetails, practical: saveMyPractical }} />
    </div>
  );
}
