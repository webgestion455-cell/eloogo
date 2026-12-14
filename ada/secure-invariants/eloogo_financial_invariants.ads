pragma SPARK_Mode (On);

package ElooGo_Financial_Invariants is
   subtype Minor_Units is Long_Long_Integer range 0 .. Long_Long_Integer'Last;
   subtype Item_Quantity is Positive range 1 .. 1_000_000;

   --  Proves that line totals cannot overflow the signed 64-bit money domain.
   function Checked_Line_Total
     (Unit_Price : Minor_Units;
      Quantity   : Item_Quantity) return Minor_Units
   with
     Pre  => Unit_Price <= Minor_Units'Last / Long_Long_Integer (Quantity),
     Post => Checked_Line_Total'Result =
       Unit_Price * Long_Long_Integer (Quantity);

   --  Proves safe accumulation of non-negative monetary values.
   function Checked_Add
     (Left  : Minor_Units;
      Right : Minor_Units) return Minor_Units
   with
     Pre  => Left <= Minor_Units'Last - Right,
     Post => Checked_Add'Result = Left + Right;
end ElooGo_Financial_Invariants;
