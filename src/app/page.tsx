import { WebMvpClient } from "@/app/web-mvp-client";
import { getPublicGoogleMapsApiKey } from "@/lib/web-env";

export default function Page() {
  return <WebMvpClient googleMapsApiKey={getPublicGoogleMapsApiKey()} />;
}
