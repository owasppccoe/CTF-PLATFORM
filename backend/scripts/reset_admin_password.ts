import 'dotenv/config';
import { supabase } from '../src/lib/supabase';
import { hashPassword } from '../src/lib/crypto';

async function resetPassword() {
    const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const newPassword = process.env.ADMIN_PASSWORD || '';

    if (!email || !newPassword) {
        console.error('Usage: ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD="your-new-password" npx tsx src/reset_admin_password.ts');
        process.exit(1);
    }

    if (newPassword.length < 12) {
        console.error('Password must be at least 12 characters.');
        process.exit(1);
    }

    const passwordHash = await hashPassword(newPassword);

    // Check if admin exists
    const { data: existing } = await supabase
        .from('admins')
        .select('id, email')
        .eq('email', email)
        .maybeSingle();

    if (existing) {
        const { error } = await supabase
            .from('admins')
            .update({ password_hash: passwordHash })
            .eq('id', existing.id);

        if (error) {
            console.error('Error updating password:', error);
            process.exit(1);
        }
        console.log(`\n========================================`);
        console.log(`Admin password updated successfully!`);
        console.log(`Email:    ${existing.email}`);
        console.log(`========================================\n`);
    } else {
        const { data: created, error } = await supabase
            .from('admins')
            .insert({ email, password_hash: passwordHash })
            .select('id, email')
            .single();

        if (error) {
            console.error('Error creating admin:', error);
            process.exit(1);
        }
        console.log(`\n========================================`);
        console.log(`Admin account created successfully!`);
        console.log(`Email:    ${created.email}`);
        console.log(`========================================\n`);
    }
}

resetPassword();