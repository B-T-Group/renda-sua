import { Navigate, useLocation, useParams } from 'react-router-dom';

/**
 * The old full item form is gone; each part of an item is edited from its item page.
 * Old links (/business/items/edit/:itemId, bookmarks, emails) land on that page, keeping ?businessId.
 */
export default function ItemEditRedirect() {
  const { itemId } = useParams<{ itemId: string }>();
  const { search } = useLocation();
  return <Navigate to={itemId ? `/business/items/${itemId}${search}` : `/business/items${search}`} replace />;
}
