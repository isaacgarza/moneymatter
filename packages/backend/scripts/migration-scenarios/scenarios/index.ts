import type { MigrationScenarioFile } from '../types';
import addLoanPaymentFrequency from './add-loan-payment-frequency';
import addPortfolioAccounts from './add-portfolio-accounts';
import foldOverdraftIntoCreditCard from './fold-overdraft-into-credit-card';
import renameVehiclesToAssetDetails from './rename-vehicles-to-asset-details';
import splitVehicleDetailsFromAssetDetails from './split-vehicle-details-from-asset-details';

/**
 * Every migration that has scenarios. To check a new migration against seeded data, add a file
 * here that default-exports a `MigrationScenarioFile` and list it below; the runner orders them by
 * migration name, so the order of this list does not matter.
 */
export const SCENARIO_FILES: MigrationScenarioFile[] = [
  addLoanPaymentFrequency,
  addPortfolioAccounts,
  foldOverdraftIntoCreditCard,
  renameVehiclesToAssetDetails,
  splitVehicleDetailsFromAssetDetails,
];
