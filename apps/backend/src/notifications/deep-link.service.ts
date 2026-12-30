import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Configuration } from '../config/configuration';

export interface DeepLinkPair {
  /** Custom scheme URL for installed apps, e.g. rendasua://orders/{id} */
  app: string;
  /** HTTPS universal link, e.g. https://rendasua.com/app/orders/{id} */
  universal: string;
  /** Relative web/PWA path used by existing push payloads */
  path: string;
}

@Injectable()
export class DeepLinkService {
  private readonly scheme = 'rendasua';

  constructor(private readonly configService: ConfigService<Configuration>) {}

  order(orderId: string): DeepLinkPair {
    return this.build(`orders/${orderId}`, `/orders/${orderId}`);
  }

  /** P1: delivered notification target; the client opens it in the client persona. */
  deliveryConfirm(orderId: string): DeepLinkPair {
    return this.build(
      `orders/${orderId}/confirm?persona=client`,
      `/orders/${orderId}/confirm?persona=client`
    );
  }

  /** Superuser-only intervention view; not the persona-owned order screen. */
  adminOrder(orderId: string): DeepLinkPair {
    return this.build(`admin/orders/${orderId}`, `/admin/orders/${orderId}`);
  }

  /** Admin export order review page. */
  adminExportOrder(orderId: string): DeepLinkPair {
    return this.build(
      `admin/export-orders/${orderId}`,
      `/admin/export-orders/${orderId}`
    );
  }

  /** WhatsApp support inbox conversation (mobile admin shell). */
  whatsAppInbox(conversationId: string): DeepLinkPair {
    return this.build(
      `admin/whatsapp/${conversationId}`,
      `/admin/whatsapp/${conversationId}`
    );
  }

  delivery(offerOrDeliveryId: string): DeepLinkPair {
    return this.build(
      `deliveries/${offerOrDeliveryId}`,
      `/orders/${offerOrDeliveryId}`
    );
  }

  chat(threadOrOrderId: string): DeepLinkPair {
    return this.build(
      `chat/${threadOrOrderId}`,
      `/orders/${threadOrOrderId}/messages`
    );
  }

  wallet(): DeepLinkPair {
    return this.build('wallet', '/accounts');
  }

  rental(bookingOrRequestId: string): DeepLinkPair {
    return this.build(
      `rentals/${bookingOrRequestId}`,
      `/rentals/bookings/${bookingOrRequestId}`
    );
  }

  rentalListing(listingId: string): DeepLinkPair {
    return this.build(
      `rentals/listings/${listingId}`,
      `/rentals/listings/${listingId}`
    );
  }

  rentalRequest(requestId: string): DeepLinkPair {
    return this.build(
      `rentals/requests/${requestId}`,
      `/business/rentals/requests`
    );
  }

  productInterest(): DeepLinkPair {
    return this.build(
      'business/product-interest',
      '/business/product-interest'
    );
  }

  verification(): DeepLinkPair {
    return this.build('verification', '/documents');
  }

  reel(reelId: string, removed = false): DeepLinkPair {
    const suffix = removed ? `${reelId}?removed=1` : reelId;
    return this.build(`reels/${suffix}`, `/reels/${reelId}`);
  }

  myReels(): DeepLinkPair {
    return this.build('business/my-reels', '/business/reels/mine');
  }

  /** Build links for an arbitrary app-relative path (no leading slash). */
  custom(appRelativePath: string, webPath: string): DeepLinkPair {
    return this.build(appRelativePath.replace(/^\//, ''), webPath);
  }

  /** Absolute web URL for a relative web path (for links that must open the web admin). */
  webUrl(path: string): string {
    return `${this.webOrigin()}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private build(appRelative: string, webPath: string): DeepLinkPair {
    const path = webPath.startsWith('/') ? webPath : `/${webPath}`;
    const base = this.webOrigin();
    return {
      app: `${this.scheme}://${appRelative}`,
      universal: `${base}/app/${appRelative}`,
      path,
    };
  }

  private webOrigin(): string {
    const url = this.configService.get<string>('publicAppUrl');
    return (url || 'https://app.rendasua.com').replace(/\/$/, '');
  }
}
