import { API_VERSION, ok, route } from "@/lib/api";
import { SITE_NAME, abs } from "@/lib/site";

// Where the API starts (issue #209): what exists, so an app or a developer can find their way. See docs/API.md.
export const GET = route(() => {
  const at = (path: string) => abs(`/api/v1${path}`);
  return ok({
    name: `${SITE_NAME} API`,
    version: API_VERSION,
    endpoints: {
      categories: at("/categories"),
      listings: at("/listings"),
      listing: at("/listings/{slug}"),
      item: at("/listings/{slug}/items/{id}"),
      items: at("/items?kind={kind}"),
      emergency: at("/emergency"),
      // Signing in and the signed-in person's own things (issue #213); see docs/API.md.
      signInCode: at("/auth/code"),
      signInVerify: at("/auth/verify"),
      refresh: at("/auth/refresh"),
      signOut: at("/auth/sign-out"),
      me: at("/me"),
      saved: at("/me/saved"),
      // What a signed-in person sends and follows (issue #215).
      contact: at("/listings/{slug}/contact"),
      request: at("/listings/{slug}/requests"),
      review: at("/listings/{slug}/reviews"),
      conciergeRequests: at("/concierge-requests"),
      contactMessages: at("/contact-messages"),
      myRequests: at("/me/requests"),
      myPayments: at("/me/payments"),
    },
  });
});
