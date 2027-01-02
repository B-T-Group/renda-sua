import { useEffect, useRef, useState } from 'react';
import { useApiClient } from './useApiClient';

export interface DeliveryFeeResponse {
  success: boolean;
  deliveryFee: number;
  isFirstOrderClient?: boolean;
  baseDeliveryFeeBeforeDiscount?: number;
  firstOrderBaseDeliveryDiscountAmount?: number;
  baseDeliveryFee?: number;
  perKmDeliveryFee?: number;
  distance?: number;
  method: 'distance_based' | 'flat_fee';
  currency: string;
  message: string;
  deliveryFeeWaived?: boolean;
  deliveryFeeBeforeWaiver?: number | null;
}

export const useDeliveryFee = (
  itemId: string | null,
  addressId?: string | null,
  requiresFastDelivery?: boolean,
  subtotal?: number
) => {
  const [deliveryFee, setDeliveryFee] = useState<DeliveryFeeResponse | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const apiClient = useApiClient();
  // Separate display snapshot: the existing pricing state and requests stay unchanged.
  const requestKey = JSON.stringify([
    itemId,
    addressId,
    requiresFastDelivery,
    subtotal,
  ]);
  const [cardFee, setCardFee] = useState<{
    key: string;
    data: DeliveryFeeResponse | null;
    error: string | null;
  } | null>(null);
  const sequence = useRef(0);

  useEffect(() => {
    const currentSequence = ++sequence.current;
    setCardFee(null);
    const fetchDeliveryFee = async () => {
      if (!itemId || !apiClient) {
        setDeliveryFee(null);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams();
        if (addressId) {
          params.append('addressId', addressId);
        }
        if (requiresFastDelivery) {
          params.append('requiresFastDelivery', 'true');
        }
        if (subtotal != null && subtotal > 0) {
          params.append('subtotal', String(subtotal));
        }

        const queryString = params.toString();
        const url = `/orders/item/${itemId}/deliveryFee${
          queryString ? `?${queryString}` : ''
        }`;

        const response = await apiClient.get(url);

        if (response.data.success) {
          setDeliveryFee(response.data);
          if (currentSequence === sequence.current) {
            setCardFee({ key: requestKey, data: response.data, error: null });
          }
        } else {
          setError(response.data.message || 'Failed to fetch delivery fee');
          if (currentSequence === sequence.current) {
            setCardFee({
              key: requestKey,
              data: null,
              error: response.data.message || 'Failed to fetch delivery fee',
            });
          }
        }
      } catch (err: any) {
        console.error('Error fetching delivery fee:', err);
        setError(
          err.response?.data?.error ||
            err.message ||
            'Failed to fetch delivery fee'
        );
        if (currentSequence === sequence.current) {
          setCardFee({
            key: requestKey,
            data: null,
            error:
              err.response?.data?.error ||
              err.message ||
              'Failed to fetch delivery fee',
          });
        }
      } finally {
        setLoading(false);
      }
    };

    fetchDeliveryFee();
  }, [itemId, addressId, requiresFastDelivery, subtotal, apiClient, requestKey]);

  return {
    deliveryFee,
    loading,
    error,
    cardFee: cardFee?.key === requestKey ? cardFee : null,
    refetch: () => {
      if (Boolean(itemId) && Boolean(apiClient)) {
        setLoading(true);
        setError(null);
        // Trigger the useEffect by updating the dependency
        setDeliveryFee(null);
      }
    },
  };
};
