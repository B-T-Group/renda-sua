import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import React, { Suspense, lazy } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { usePublicBrowserGeo } from '../../hooks/usePublicBrowserGeo';
import { useRestaurantMenu } from '../../hooks/useRestaurants';
import StorePage from './StorePage';

const RestaurantPage = lazy(() => import('./RestaurantPage'));

/**
 * /store/:id?menu=food opens the restaurant menu page when the location is a
 * restaurant with a public menu; otherwise the usual store page. The menu request
 * is shared (cached) with RestaurantPage, so it is made once.
 */
const StoreOrRestaurantPage: React.FC = () => {
  const { businessId } = useParams<{ businessId: string }>();
  const [searchParams] = useSearchParams();
  const foodMenu = searchParams.get('menu') === 'food';
  const browserGeo = usePublicBrowserGeo(foodMenu);
  const { menu, status } = useRestaurantMenu(businessId, {
    anonymousOrigin: browserGeo,
    enabled: foodMenu,
  });

  if (!foodMenu || status === 'not_restaurant' || status === 'error') {
    return <StorePage />;
  }
  if (status === 'loading') {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
        <CircularProgress />
      </Box>
    );
  }
  return (
    <Suspense
      fallback={
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
          <CircularProgress />
        </Box>
      }
    >
      <RestaurantPage initialMenu={menu} />
    </Suspense>
  );
};

export default StoreOrRestaurantPage;
