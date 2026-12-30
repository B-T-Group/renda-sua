import React, { useEffect } from 'react';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { ActivityIndicator, Snackbar } from 'react-native-paper';
import { AddItemBuildingStep } from '../../components/business/add-item/AddItemBuildingStep';
import { AddItemExtraDetailsForm } from '../../components/business/add-item/AddItemExtraDetailsForm';
import { AddItemLooksRightStep } from '../../components/business/add-item/AddItemLooksRightStep';
import { AddItemSuccessStep } from '../../components/business/add-item/AddItemSuccessStep';
import { AddItemUploadStep } from '../../components/business/add-item/AddItemUploadStep';
import { BusinessListingWizardShell } from '../../components/business/BusinessListingWizardShell';
import {
  SALE_STEP,
  useBusinessAddItemFromImage,
} from '../../hooks/business/useBusinessAddItemFromImage';
import {
  SALE_VISIBLE_STEP_COUNT,
  saleWizardStepDisplay,
} from '../../utils/addItemPhotoFirst';
import type { BusinessRootStackParamList } from '../../navigation/types';
import { RestaurantPromptCard } from '../../components/business/add-item/RestaurantPromptCard';
import { useRestaurantPrompt } from '../../hooks/business/useRestaurantPrompt';

export default function BusinessAddItemFromImageScreen() {
  const { t } = useTranslation();
  const route =
    useRoute<RouteProp<BusinessRootStackParamList, 'BusinessAddItemFromImage'>>();
  const initialLocationId = route.params?.locationId;
  const returnToDashboard = route.params?.returnToDashboard === true;
  const wizard = useBusinessAddItemFromImage({ initialLocationId });
  const created = wizard.createdItem;
  const restaurantPrompt = useRestaurantPrompt({
    locationId: created?.locationId,
    isCookedFood: created?.isCookedFood === true,
    published: wizard.step === SALE_STEP.done && Boolean(created) && !wizard.savedAsDraft,
  });

  const handleRestart = () => {
    Alert.alert(
      t('business.onboarding.firstSale.restartTitle', 'Start over?'),
      t(
        'business.onboarding.firstSale.restartBody',
        'This will clear all your photos and progress. Are you sure?'
      ),
      [
        { text: t('common.cancel', 'Cancel'), style: 'cancel' },
        {
          text: t('business.onboarding.firstSale.restartConfirm', 'Start over'),
          style: 'destructive',
          onPress: () => wizard.resetWizard(),
        },
      ]
    );
  };

  useEffect(() => {
    if (
      !returnToDashboard ||
      wizard.step !== SALE_STEP.done ||
      !wizard.createdItem ||
      wizard.savedAsDraft
    ) {
      return;
    }
    wizard.navigation.replace('BusinessSetupStepSuccess', {
      step: 'catalog',
      variant: 'complete',
      isRental: false,
    });
  }, [
    returnToDashboard,
    wizard.step,
    wizard.createdItem,
    wizard.savedAsDraft,
    wizard.navigation,
  ]);

  const labels = [
    t('business.addItem.steps.photos', 'Photos'),
    t('business.addItem.steps.building', 'Getting ready'),
    t('business.addItem.steps.looks', 'Check and publish'),
    t('business.onboarding.firstSale.steps.done', 'Done'),
  ];
  const stepDisplay = saleWizardStepDisplay(wizard.step);

  return (
    <BusinessListingWizardShell
      title={t(
        'business.addItem.title',
        'Add an item'
      )}
      stepIndex={(stepDisplay?.visibleStep ?? 1) - 1}
      stepCount={SALE_VISIBLE_STEP_COUNT}
      stepLabel={labels[wizard.step] ?? labels[0]}
      progressLabel={t(
        'business.onboarding.firstSale.stepProgress',
        'Step {{current}} of {{total}}',
        {
          current: stepDisplay?.visibleStep ?? 1,
          total: SALE_VISIBLE_STEP_COUNT,
        }
      )}
      hideProgress={!stepDisplay}
      onBack={wizard.goBack}
      onRestart={wizard.step < SALE_STEP.done ? handleRestart : undefined}
    >
      {wizard.step === SALE_STEP.photos && wizard.editingPhotoDetails ? (
        <AddItemExtraDetailsForm
          fromPhotos
          photoUri={wizard.assets[0]?.uri}
          initialName={wizard.form.name}
          initialDetails={wizard.sellerDetails.details ?? ''}
          onRetryWithDetails={wizard.savePhotoDetails}
          onBackToPhotos={wizard.closePhotoDetails}
        />
      ) : wizard.step === SALE_STEP.photos ? (
        <AddItemUploadStep
          assets={wizard.assets}
          busy={wizard.busy}
          profileLoading={wizard.profileLoading}
          canContinue={wizard.canContinuePhotos}
          minPhotos={wizard.minPhotos}
          aiTokens={wizard.aiTokens}
          cleanupKinds={wizard.cleanupKinds}
          onCleanupKindChange={wizard.setCleanupKindAt}
          onBuyTokens={wizard.buyTokens}
          onPick={() => void wizard.pickImages()}
          onTakePhoto={() => void wizard.takePhoto()}
          onRemove={wizard.removeAssetAt}
          onSetMain={wizard.setMainAt}
          onContinue={() => void wizard.startProcessing()}
          onAddDetails={wizard.openPhotoDetails}
          onImportFromUrl={() => {
            const locationId = initialLocationId || wizard.form.locationId;
            wizard.navigation.navigate(
              'BusinessImportFromUrl',
              locationId ? { locationId } : undefined
            );
          }}
          savedDetails={
            wizard.sellerDetails.name
              ? {
                  name: wizard.form.name || wizard.sellerDetails.name,
                  details: wizard.sellerDetails.details,
                }
              : undefined
          }
          uploadedFlags={wizard.assets.map((_, i) => !!wizard.imageIds[i])}
          intro={t(
            'business.addItem.photos.intro',
            'One clear photo is enough. We fill in the name, price and category for you.'
          )}
          continueLabel={t('business.addItem.photos.continue', 'Fill it in for me')}
        />
      ) : null}

      {wizard.step === SALE_STEP.building ? (
        <AddItemBuildingStep
          photoUri={wizard.assets[0]?.uri}
          stages={wizard.processingStages}
          failed={wizard.processingFailed}
          timedOut={wizard.processingTimedOut}
          error={wizard.processingError}
          onRetry={wizard.retryProcessing}
          onBackToPhotos={wizard.backToPhotos}
          needsExtraDetails={wizard.needsExtraDetails}
          retryingWithDetails={wizard.retryingWithDetails}
          initialName={wizard.form.name}
          initialDetails={wizard.sellerDetails.details ?? ''}
          onRetryWithDetails={(input) =>
            void wizard.retryWithExtraDetails(input)
          }
          onContinueManually={wizard.continueManuallyFromDetails}
        />
      ) : null}

      {wizard.step === SALE_STEP.looks ? (
        <AddItemLooksRightStep
          values={wizard.form}
          currency={wizard.currency}
          previewImageUri={wizard.previewImageUri}
          aiLoading={wizard.aiLoading}
          aiFilled={wizard.aiFilled}
          aiFailed={wizard.aiFailed}
          confidence={wizard.confidence}
          duplicateCandidates={wizard.duplicateCandidates}
          categoryAlternates={wizard.categoryAlternates}
          priceHint={wizard.priceHint}
          locations={wizard.locations}
          locationsLoading={wizard.locationsLoading}
          isFoodItem={wizard.isFoodItem}
          busy={wizard.busy}
          onChange={wizard.onFormChange}
          onUseSuggestedPrice={wizard.applySuggestedPrice}
          onRetryAi={wizard.retryAi}
          onAddStockToDuplicate={wizard.onAddStockToDuplicate}
          onNewLocation={() => wizard.navigation.navigate('BusinessLocationForm', {})}
          onPublish={() => void wizard.publish()}
          onSaveForLater={() => void wizard.saveForLater()}
          nameSuggestion={wizard.nameSuggestion}
          onUseNameSuggestion={wizard.applyNameSuggestion}
          sellerKept={wizard.sellerKept}
          sellerPriceKept={wizard.sellerPriceKept}
          draftSuggestions={wizard.draftSuggestions}
          photoQuality={wizard.photoQuality}
        />
      ) : null}

      {wizard.step === SALE_STEP.done &&
      wizard.createdItem &&
      returnToDashboard &&
      !wizard.savedAsDraft ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
      ) : null}

      {wizard.step === SALE_STEP.done &&
      wizard.createdItem &&
      (!returnToDashboard || wizard.savedAsDraft) ? (
        <AddItemSuccessStep
          item={wizard.createdItem}
          businessId={wizard.businessId}
          businessName={wizard.businessName}
          locationName={wizard.locationName}
          photoUri={wizard.previewImageUri}
          savedAsDraft={wizard.savedAsDraft}
          photoCount={wizard.assets.length}
          onBackToItems={() =>
            wizard.navigation.navigate(
              'BusinessItemsList',
              initialLocationId ? { locationId: initialLocationId } : undefined
            )
          }
          onBackToDashboard={() =>
            wizard.navigation.reset({
              index: 0,
              routes: [
                {
                  name: 'BusinessMainTabs',
                  params: { screen: 'BusinessDashboard' },
                },
              ],
            })
          }
          onViewItem={() =>
            wizard.navigation.replace('BusinessItemDetail', {
              itemId: wizard.createdItem!.id,
            })
          }
          onAddAnother={() => wizard.resetWizard()}
          onMakeReel={wizard.openReelForItem}
          onPhotoAdded={() =>
            wizard.navigation.replace('BusinessItemDetail', {
              itemId: wizard.createdItem!.id,
            })
          }
          onEnrichmentError={wizard.setSnackbarMessage}
          promptSlot={
            <RestaurantPromptCard
              state={restaurantPrompt.state}
              locationName={wizard.locationName}
              saving={restaurantPrompt.saving}
              onAccept={() => void restaurantPrompt.accept()}
              onDismiss={restaurantPrompt.dismiss}
            />
          }
        />
      ) : null}

      <Snackbar
        visible={!!wizard.snackbar}
        onDismiss={wizard.dismissSnackbar}
        duration={4000}
      >
        {wizard.snackbar}
      </Snackbar>
    </BusinessListingWizardShell>
  );
}
