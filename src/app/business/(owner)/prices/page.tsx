import { ListingExtras } from "@/components/business/ListingExtras";
import { requireOwner } from "@/lib/business-owner";
import { loadExtras } from "@/lib/listing-extras";
import { loadItems } from "@/lib/sale-items-server";
import { answerMyStillForSale, copyMyItem, deleteMyItem, importMyItems, saveMyDetails, saveMyItem, saveMyPractical, saveMyPriceList, setMyItemStatus, uploadOwnerPhotos } from "../../actions";
import { PageTitle } from "../parts";

/** Prices & details (issue #175, canvas board L): the price list, the category's questions, hours and payment. */
export default async function Prices() {
  const { business: b, viewer } = await requireOwner("/business/prices");
  const [data, sale] = await Promise.all([loadExtras(b.id), loadItems(b.id)]);
  return (
    <div className="space-y-5">
      <PageTitle
        title={sale.length ? "Prices & items" : "Prices & details"}
        sub={sale.length ? "What customers see under Prices, your items for sale and About on your listing. Changes go live when you save." : "What customers see under Prices and About on your listing. Changes go live when you save."}
      />
      <ListingExtras
        data={{ ...data, sale }}
        readOnly={Boolean(viewer)}
        save={{ prices: saveMyPriceList, details: saveMyDetails, practical: saveMyPractical, items: { save: saveMyItem, setStatus: setMyItemStatus, remove: deleteMyItem, upload: uploadOwnerPhotos, copy: copyMyItem, still: answerMyStillForSale, import: importMyItems } }}
      />
    </div>
  );
}
