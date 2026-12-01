import { RecordId } from '@bt/shared/types';
import { IdColumn } from '@common/types/id-column';
import { Money } from '@common/types/money';
import { MoneyField } from '@common/types/money-column';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import Users from '@models/users.model';
import VehicleDetails from '@models/vehicle-details.model';
import { BelongsTo, Column, HasMany, HasOne, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';

/**
 * 1:1 detail row of an asset account, keyed by the account; the account's subtype lives only on the
 * account (`accountCategory`). It holds what every asset has: owner, purchase price and date, cost basis, and
 * the address of real estate. A vehicle's own columns are in its `VehicleDetails` row (`vehicle`),
 * which other subtypes do not have.
 */
@Table({
  tableName: 'AssetDetails',
  timestamps: true,
  freezeTableName: true,
})
export default class AssetDetails extends Model {
  @Column(IdColumn())
  declare id: RecordId;

  @ForeignKey(() => Accounts)
  @Column({
    type: DataType.UUID,
    allowNull: false,
    unique: true,
  })
  accountId!: RecordId;

  @ForeignKey(() => Users)
  @Column({
    type: DataType.INTEGER,
    allowNull: false,
  })
  userId!: number;

  @MoneyField()
  declare purchasePrice: Money;

  @Column({
    type: DataType.DATEONLY,
    allowNull: false,
  })
  purchaseDate!: string;

  /**
   * What the asset cost the owner for gain purposes, when that differs from the purchase price
   * (an inherited or gifted asset, or one the owner has improved). Null means the purchase price.
   * Never changes the asset's value, which the valuation log owns.
   */
  @MoneyField({ allowNull: true })
  declare costBasis: Money | null;

  /** Day the asset was sold; null while it is owned. The valuation log holds a zero entry from this day. */
  @Column({ type: DataType.DATEONLY, allowNull: true })
  soldDate!: string | null;

  /** What the buyer paid, in the account's currency; null while owned. */
  @MoneyField({ allowNull: true })
  declare salePrice: Money | null;

  /** Costs of selling (agent, legal, taxes paid at sale), in the account's currency; null while owned. */
  @MoneyField({ allowNull: true })
  declare sellingCosts: Money | null;

  /** Street address of a real estate asset; null for every other subtype. */
  @Column({
    type: DataType.STRING(255),
    allowNull: true,
  })
  address!: string | null;

  declare createdAt: Date;
  declare updatedAt: Date;

  @BelongsTo(() => Accounts)
  account!: Accounts;

  @BelongsTo(() => Users)
  user!: Users;

  /** Present for a vehicle only. */
  @HasOne(() => VehicleDetails, { foreignKey: 'assetDetailsId' })
  vehicle?: VehicleDetails;

  /** The account's valuation log; the latest entry is the depreciation anchor. */
  @HasMany(() => AccountValuations, { foreignKey: 'accountId', sourceKey: 'accountId', constraints: false })
  valuations?: AccountValuations[];
}
