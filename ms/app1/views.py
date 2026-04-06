from django.shortcuts import render
import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.conf import settings
from supabase import create_client, Client

supabase: Client = create_client(settings.SUPABASE_URL, settings.SUPABASE_KEY)

def index(request):
    return render(request, 'index.html')

def get_data(request):
    try:
        cat_res  = supabase.table('categories').select('*').order('created_at').execute()
        prod_res = supabase.table('products').select('*').order('created_at', desc=True).execute()
        sale_res = supabase.table('sales').select('*').order('date', desc=True).execute()
        try:
            log_res = supabase.table('activity_log').select('*').order('created_at', desc=True).limit(50).execute()
            logs = log_res.data or []
        except:
            logs = []
        return JsonResponse({
            'products':   prod_res.data or [],
            'sales':      sale_res.data or [],
            'categories': cat_res.data  or [],
            'logs':       logs,
        })
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=500)

def _log(action, detail=''):
    try:
        supabase.table('activity_log').insert({'action': action, 'detail': detail}).execute()
    except:
        pass

# ── PRODUCTS ──────────────────────────────────────────────────────────
@csrf_exempt
def add_product(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        data.pop('catName', None)
        data.pop('catIcon', None)
        try:
            res = supabase.table('products').insert(data).execute()
            _log('product_added', data.get('name', ''))
            return JsonResponse({'status': 'ok', 'data': res.data})
        except Exception as e:
            err_str = str(e)
            if 'cost_price' in err_str or 'profit_per_unit' in err_str or 'column' in err_str:
                data.pop('cost_price', None)
                data.pop('profit_per_unit', None)
                try:
                    res = supabase.table('products').insert(data).execute()
                    _log('product_added', data.get('name', ''))
                    return JsonResponse({'status': 'ok', 'data': res.data})
                except Exception as e2:
                    return JsonResponse({'error': str(e2)}, status=500)
            return JsonResponse({'error': err_str}, status=500)

@csrf_exempt
def update_product(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        pid  = data.pop('id', None)
        data.pop('catName', None)
        data.pop('catIcon', None)
        if not pid:
            return JsonResponse({'error': 'No ID'}, status=400)
        try:
            res = supabase.table('products').update(data).eq('id', pid).execute()
            _log('product_updated', data.get('name', ''))
            return JsonResponse({'status': 'ok', 'data': res.data})
        except Exception as e:
            err_str = str(e)
            if 'cost_price' in err_str or 'profit_per_unit' in err_str or 'column' in err_str:
                data.pop('cost_price', None)
                data.pop('profit_per_unit', None)
                try:
                    res = supabase.table('products').update(data).eq('id', pid).execute()
                    _log('product_updated', data.get('name', ''))
                    return JsonResponse({'status': 'ok', 'data': res.data})
                except Exception as e2:
                    return JsonResponse({'error': str(e2)}, status=500)
            return JsonResponse({'error': err_str}, status=500)

@csrf_exempt
def delete_product(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        pid  = data.get('id')
        name = data.get('name', '')
        try:
            supabase.table('products').delete().eq('id', pid).execute()
            _log('product_deleted', name)
            return JsonResponse({'status': 'ok'})
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=500)

# ── SALES ─────────────────────────────────────────────────────────────
@csrf_exempt
def add_sale(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        try:
            p_res = supabase.table('products').select('stock').eq('id', data['productId']).execute()
            if p_res.data:
                new_stock = max(0, p_res.data[0]['stock'] - int(data['qty']))
                supabase.table('products').update({'stock': new_stock}).eq('id', data['productId']).execute()
            res = supabase.table('sales').insert(data).execute()
            sale_name = data.get('sale_name', '')
            detail = f"{data.get('productName','')} ×{data.get('qty','')} = {data.get('total','')} د.ع"
            if sale_name:
                detail = f"[{sale_name}] " + detail
            _log('sale_recorded', detail)
            return JsonResponse({'status': 'ok', 'data': res.data})
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=500)

@csrf_exempt
def delete_sale(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        sid  = data.get('id')
        try:
            # First, fetch the sale to restore stock
            sale_res = supabase.table('sales').select('*').eq('id', sid).execute()
            if sale_res.data:
                s = sale_res.data[0]
                # Restore stock to the product
                p_res = supabase.table('products').select('stock').eq('id', s.get('productId')).execute()
                if p_res.data:
                    restored = p_res.data[0]['stock'] + int(s.get('qty', 0))
                    supabase.table('products').update({'stock': restored}).eq('id', s.get('productId')).execute()
            supabase.table('sales').delete().eq('id', sid).execute()
            _log('sale_deleted', f"Sale #{sid[:8]}")
            return JsonResponse({'status': 'ok'})
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=500)

# ── CATEGORIES ────────────────────────────────────────────────────────
@csrf_exempt
def add_category(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        try:
            res = supabase.table('categories').insert(data).execute()
            _log('category_added', data.get('name', ''))
            return JsonResponse({'status': 'ok', 'data': res.data})
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=500)

@csrf_exempt
def delete_category(request):
    if request.method == 'POST':
        data = json.loads(request.body)
        cid  = data.get('id')
        name = data.get('name', '')
        try:
            supabase.table('categories').delete().eq('id', cid).execute()
            _log('category_deleted', name)
            return JsonResponse({'status': 'ok'})
        except Exception as e:
            return JsonResponse({'error': str(e)}, status=500)

# ── BARCODE ───────────────────────────────────────────────────────────
def lookup_barcode(request):
    sku = request.GET.get('sku', '').strip()
    if not sku:
        return JsonResponse({'error': 'No SKU'}, status=400)
    try:
        res = supabase.table('products').select('*').eq('sku', sku).execute()
        if res.data:
            return JsonResponse({'found': True, 'product': res.data[0]})
        res2 = supabase.table('products').select('*').ilike('name', f'%{sku}%').execute()
        if res2.data:
            return JsonResponse({'found': True, 'product': res2.data[0]})
        return JsonResponse({'found': False})
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=500)
