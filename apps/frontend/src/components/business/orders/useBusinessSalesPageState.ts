import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  readBusinessSalesSelection,
  writeBusinessSalesSelection,
  type OrdersPeriodChoice,
  type SalesStatus,
  type SalesView,
} from '../../../utils/businessOrderSales';

/** Period / view / status selection for business orders, kept in the URL. */
export function useBusinessSalesPageState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const selection = readBusinessSalesSelection(searchParams);

  const update = useCallback(
    (next: { view: SalesView; period: OrdersPeriodChoice; status?: SalesStatus }) => {
      setSearchParams((params) => writeBusinessSalesSelection(params, next), {
        replace: true,
      });
    },
    [setSearchParams]
  );

  const setPeriod = useCallback(
    (period: OrdersPeriodChoice) =>
      update({ view: selection.view, period, status: selection.status }),
    [selection.view, selection.status, update]
  );
  const setView = useCallback(
    (view: SalesView) =>
      update({ view, period: selection.period, status: selection.status }),
    [selection.period, selection.status, update]
  );
  const setStatus = useCallback(
    (status: SalesStatus) =>
      update({ view: selection.view, period: selection.period, status }),
    [selection.view, selection.period, update]
  );

  return { ...selection, setPeriod, setView, setStatus };
}
