pragma SPARK_Mode (On);

package body ElooGo_Financial_Invariants is
   function Checked_Line_Total
     (Unit_Price : Minor_Units;
      Quantity   : Item_Quantity) return Minor_Units
   is
   begin
      return Unit_Price * Long_Long_Integer (Quantity);
   end Checked_Line_Total;

   function Checked_Add
     (Left  : Minor_Units;
      Right : Minor_Units) return Minor_Units
   is
   begin
      return Left + Right;
   end Checked_Add;
end ElooGo_Financial_Invariants;
