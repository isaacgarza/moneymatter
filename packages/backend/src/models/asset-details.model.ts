import { DEPRECIATION_PRESET, RecordId, VEHICLE_CLASS } from '@bt/shared/types';
import { IdColumn } from '@common/types/id-column';
import { Money } from '@common/types/money';
import { MoneyField } from '@common/types/money-column';
import AccountValuations from '@models/account-valuations.model';
import Accounts from '@models/accounts.model';
import Users from '@models/users.model';
import { BelongsTo, Column, HasMany, DataType, ForeignKey, Model, Table } from 'sequelize-typescript';

/**
 * 1:1 detail row of an asset account, keyed by the account; the account's subtype lives only on the
 * account (`accountCategory`). The valuation columns (purchase price and date, value computed at) are
 * shared by every asset; make, model, trim, year, class and mileage describe a vehicle and the
 * depreciation columns drive its value curve; `address` is for real estate.
 *
 * ceiling: the vehicle-only columns are nullable in the database but typed as present here, because
 * every row is a vehicle until another asset subtype can be created. Upgrade trigger: the first
 * non-vehicle asset flow, which must move vehicle-only reads behind a per-subtype type.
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

  @Column({
    type: DataType.STRING(100),
    allowNull: true,
  })
  make!: string;

  @Column({
    type: DataType.STRING(100),
    allowNull: true,
  })
  model!: string;

  @Column({
    type: DataType.STRING(100),
    allowNull: true,
  })
  trim!: string | null;

  @Column({
    type: DataType.SMALLINT,
    allowNull: true,
  })
  year!: number;

  @Column({
    type: DataType.STRING(20),
    allowNull: true,
  })
  vehicleClass!: VEHICLE_CLASS;

  @MoneyField()
  declare purchasePrice: Money;

  @Column({
    type: DataType.DATEONLY,
    allowNull: false,
  })
  purchaseDate!: string;

  @Column({
    type: DataType.STRING(20),
    allowNull: false,
    defaultValue: DEPRECIATION_PRESET.classDefault,
  })
  depreciationPreset!: DEPRECIATION_PRESET;

  @Column({
    type: DataType.DECIMAL(5, 2),
    allowNull: true,
  })
  customAnnualRatePct!: string | null;

  @Column({
    type: DataType.DECIMAL(5, 2),
    allowNull: false,
    defaultValue: 10,
  })
  salvageFloorPct!: string;

  @Column({
    type: DataType.INTEGER,
    allowNull: true,
  })
  currentMileage!: number | null;

  @Column({
    type: DataType.DATE,
    allowNull: true,
  })
  valueLastComputedAt!: Date | null;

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

  /** The account's valuation log; the latest entry is the depreciation anchor. */
  @HasMany(() => AccountValuations, { foreignKey: 'accountId', sourceKey: 'accountId', constraints: false })
  valuations?: AccountValuations[];
}
